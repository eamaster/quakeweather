import { QuakeCollection, QuakeFeature } from './types';
import { CacheManager, cacheOptions } from './cache';

const USGS_BASE = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary';
const FDSN_BASE = 'https://earthquake.usgs.gov/fdsnws/event/1/query';

import type {FeedType} from '../../shared/types';

const FEED_URLS: Record<FeedType, string> = {
  all_hour: `${USGS_BASE}/all_hour.geojson`,
  all_day: `${USGS_BASE}/all_day.geojson`,
  '2.5_day': `${USGS_BASE}/2.5_day.geojson`,
  '4.5_week': `${USGS_BASE}/4.5_week.geojson`,
  significant_month: `${USGS_BASE}/significant_month.geojson`,
};

export function calculateContextScore(feature: QuakeFeature, weather?: any): number {
  const mag = feature.properties.mag || 0;
  const depth = feature.geometry.coordinates[2] || 0;
  const windSpeed = weather?.current?.wind_speed || 0;
  const precipProb = weather?.hourly?.[0]?.pop || 0;

  // Weighted scoring (not predictive, just for ranking)
  const w1 = 10; // magnitude weight
  const w2 = 0.5; // depth weight
  const w3 = 0.3; // wind weight
  const w4 = 2; // precipitation probability weight

  const score = w1 * mag + w2 * Math.log(1 + depth) + w3 * windSpeed + w4 * precipProb;
  return Math.round(score * 100) / 100;
}

export async function fetchQuakeFeed(
  feedType: FeedType = 'all_day',
  cache: CacheManager
): Promise<QuakeCollection> {
  const url = FEED_URLS[feedType];
  const cacheKey = `quakes:${feedType}`;

  // Check cache
  const cached = await cache.get<QuakeCollection>(cacheKey);
  if (cached) {
    return cached;
  }

  const response = await fetch(url,{headers:{'User-Agent':'QuakeWeather/1.0'}});
  if (!response.ok) {
    throw new Error(`USGS API error: ${response.status} ${response.statusText}`);
  }

  const data: QuakeCollection = await response.json();

  data.features = data.features.map(feature=>({...feature,properties:{...feature.properties,contextScore:calculateContextScore(feature)}}));
  await cache.set(cacheKey,data,cacheOptions.quakes);
  return data;
}

export async function fetchQuakesFiltered(
  params: {
    starttime?: string;
    endtime?: string;
    minmagnitude?: number;
    latitude?: number;
    longitude?: number;
    maxradiuskm?: number;
  },
  cache: CacheManager
): Promise<QuakeCollection> {
  const searchParams = new URLSearchParams({
    format: 'geojson',
    orderby: 'time-asc',
    ...Object.fromEntries(
      Object.entries(params)
        .filter(([_, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)])
    ),
  });

  const url = `${FDSN_BASE}?${searchParams.toString()}`;
  const cacheKey = `quakes:filtered:${searchParams.toString()}`;

  // Check cache
  const cached = await cache.get<QuakeCollection>(cacheKey);
  if (cached) {
    return cached;
  }

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'QuakeWeather/1.0',
    },
  });

  if (!response.ok) {
    throw new Error(`USGS FDSN API error: ${response.status} ${response.statusText}`);
  }

  const data: QuakeCollection = await response.json();

  // Add context scores
  data.features = data.features.map((feature) => ({
    ...feature,
    properties: {
      ...feature.properties,
      contextScore: calculateContextScore(feature),
    },
  }));

  await cache.set(cacheKey, data, cacheOptions.quakes);

  return data;
}


import { fetchUSGSDataChunked } from '../../shared/catalog';
import { normalizeBBox, longitudeSpan } from '../../shared/geo';
import { snapBBox } from '../../shared/grid';
import { DAY_MS, type QuakeEvent } from '../../shared/etas';
import type { BBox } from '../../shared/types';

export async function fetchRegionalCatalog90d(bbox:BBox,minMagnitude:number,cache:CacheManager,end=Date.now()) {
  const snapped = snapBBox(bbox,10);
  const key = `catalog:90d:${minMagnitude}:${snapped.join(',')}:${Math.floor(end/(cacheOptions.catalog.ttl*1000))}`;
  const cached = await cache.get<QuakeEvent[]>(key);
  if (cached) return cached;
  const [w,s,e,n] = normalizeBBox([snapped[0]-5,snapped[1]-5,snapped[0]+longitudeSpan(snapped)+5,snapped[3]+5]);
  const result = await fetchUSGSDataChunked({starttime:new Date(end-90*DAY_MS).toISOString(),endtime:new Date(end).toISOString(),
    minlatitude:s,maxlatitude:n,minlongitude:w,maxlongitude:e,minmagnitude:minMagnitude});
  await cache.set(key,result,cacheOptions.catalog);
  return result;
}
