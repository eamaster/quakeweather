import { DEFAULT_ETAS_PARAMS, DAY_MS, etasIntensity, type QuakeEvent } from './etas';
import { haversineKm, isPointInBBox, R_EARTH_KM } from './geo';
import type { BBox, QuakeFeature } from './types';

export const ACTIVITY_RADIUS_KM = 100;
const MAX_AREAS = 5;
type Observation = QuakeEvent & {id:string; place:string};
export type ActivityArea = {id:string;lat:number;lon:number;place:string;count:number;strongest:number;score:number};

// Cartesian buckets avoid latitude-dependent cell sizes and the longitude seam.
// Any point within the surface radius lies in this bucket or an adjacent one.
function bucket(lat:number,lon:number) {
  const phi=lat*Math.PI/180, theta=lon*Math.PI/180;
  return [Math.cos(phi)*Math.cos(theta),Math.cos(phi)*Math.sin(theta),Math.sin(phi)]
    .map(v=>Math.floor(R_EARTH_KM*v/ACTIVITY_RADIUS_KM));
}

export function rankActivityAreas(features:QuakeFeature[],bbox:BBox,range:[number,number],now:number, includeForecastSites=false, preferredId?:string):ActivityArea[] {
  const buckets=new Map<string,Observation[]>();
  const seen=new Set<string>();
  const forecastSites=new Set<string>();
  const candidates:Observation[]=[];
  for (const feature of features) {
    const [lon,lat]=feature.geometry.coordinates;
    const {time:t,mag,place}=feature.properties;
    if (!feature.id || seen.has(feature.id) || ![lat,lon,t,mag].every(Number.isFinite) ||
        Math.abs(lat)>90 || Math.abs(lon)>180 || mag<range[0] || mag>range[1] || t>now ||
        now-t>DEFAULT_ETAS_PARAMS.timeWindowDays*DAY_MS || (feature.properties.type && feature.properties.type!=='earthquake')) continue;
    seen.add(feature.id);
    if (includeForecastSites && feature.properties.types?.split(',').includes('oaf')) forecastSites.add(feature.id);
    const event={id:feature.id,t,lat,lon,mag,place};
    const key=bucket(lat,lon).join(',');
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key)!.push(event);
    if (isPointInBBox(lat,lon,bbox)) candidates.push(event);
  }
  const peaks:ActivityArea[]=[];
  for (const event of candidates) {
    const [x,y,z]=bucket(event.lat,event.lon);
    const local:Observation[]=[];
    for (let i=x-1;i<=x+1;i++) for(let j=y-1;j<=y+1;j++) for(let k=z-1;k<=z+1;k++) {
      for(const other of buckets.get([i,j,k].join(',')) ?? []) {
        if(haversineKm(event.lat,event.lon,other.lat,other.lon)<=ACTIVITY_RADIUS_KM) local.push(other);
      }
    }
    if(!includeForecastSites && local.length<2) continue;
    peaks.push({id:event.id,lat:event.lat,lon:event.lon,place:event.place,count:local.length,
      strongest:local.reduce((m,e)=>Math.max(m,e.mag),-Infinity),
      score:etasIntensity(local,now,event.lat,event.lon,{radiusKm:ACTIVITY_RADIUS_KM})});
  }
  peaks.sort((a,b)=>Number(forecastSites.has(b.id))-Number(forecastSites.has(a.id)) || b.score-a.score || a.id.localeCompare(b.id));
  const areas:ActivityArea[]=[];
  for (const peak of peaks) {
    if(areas.every(a=>haversineKm(a.lat,a.lon,peak.lat,peak.lon)>2*ACTIVITY_RADIUS_KM)) areas.push(peak);
    if(areas.length===MAX_AREAS) break;
  }
  const preferred=peaks.find(p=>p.id===preferredId);
  if (preferred && !areas.some(a=>a.id===preferred.id)) {
    const neighbor=areas.findIndex(a=>haversineKm(a.lat,a.lon,preferred.lat,preferred.lon)<=2*ACTIVITY_RADIUS_KM);
    areas[neighbor<0 ? areas.length-1 : neighbor]=preferred;
  }
  return areas;
}
