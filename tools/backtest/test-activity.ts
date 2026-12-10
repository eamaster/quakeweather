import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rankActivityAreas} from '../../src/shared/activity';
import {DAY_MS} from '../../src/shared/etas';
import type {BBox,QuakeFeature} from '../../src/shared/types';
const now=5*DAY_MS;
const world:BBox=[-180,-90,180,90];
function quake(id:string,lon:number,lat=0,mag=4,age=1):QuakeFeature {
  return {id,geometry:{coordinates:[lon,lat,10]},properties:{type:'earthquake',place:id,time:now-age*DAY_MS,mag}} as QuakeFeature;
}
const rank=(events:QuakeFeature[],bounds=world)=>rankActivityAreas(events,bounds,[2,8],now);
test('isolated, duplicate and filtered observations cannot manufacture a cluster',()=>{
  const a=quake('a',0);
  assert.deepEqual(rank([a,a,quake('far',30),quake('weak',0,0,1),quake('future',0,0,5,-1),quake('old',0,0,5,100)]),[]);
});
test('date-line neighbors support one area and viewport filters its anchor',()=>{
  const areas=rank([quake('east',179.9),quake('west',-179.9)],[179,-1,180,1]);
  assert.equal(areas.length,1);assert.equal(areas[0].count,2);assert.equal(areas[0].id,'east');
});
test('near-pole longitude convergence is respected',()=>{
  assert.equal(rank([quake('a',0,89.95),quake('b',180,89.95)]).length,1);
});
test('recent stronger clusters rank first and ranks are independent of input order',()=>{
  const events=[quake('a',0,0,3,4),quake('b',0.05,0,3,4),quake('c',12,0,6,.3),quake('d',12.05,0,5,.4)];
  const areas=rank(events);
  assert.equal(areas.length,2);assert.equal(areas[0].id,'c');assert.equal(areas[0].strongest,6);
  assert.deepEqual(areas,rank(events.reverse()));
});

import {activeForecast,forecastUrl,MODEL_CAPABILITY} from '../../src/shared/outlook';
import app from '../../src/server/index';

test('outlook includes isolated sites and puts a forecast product before a stronger nearby observation',()=>{
  const first=quake('forecast',0,0,4);
  first.properties.types=',origin,oaf,';
  const ranked=rankActivityAreas([quake('strong',0.1,0,6),first,quake('isolated',30)],world,[0,Infinity],now,true);
  assert.deepEqual(ranked.map(a=>a.id),['forecast','isolated']);
});
test('preferred live product supplies forecast.json',()=>{
  const product=(url:string,preferredWeight:number,status='UPDATE')=>({contents:{'forecast.json':{url}},preferredWeight,updateTime:1,status});
  const detail={properties:{products:{oaf:[product('a',1),product('b',2),product('deleted',3,'DELETE')]}}};
  assert.equal(forecastUrl(detail),'b');
  assert.equal(forecastUrl({properties:{products:{}}}),undefined);
});
test('forecast windows preserve published thresholds and reject expired or invalid values',()=>{
  const window={label:'1 Day',timeStart:10,timeEnd:20,bins:[{magnitude:4,probability:0.025}]};
  const report={creationTime:10,expireTime:19,forecast:[window]};
  assert.deepEqual(activeForecast(report,11),[window]);
  assert.deepEqual(activeForecast(report,9),[]);
  assert.deepEqual(activeForecast(report,19),[]);
  assert.deepEqual(activeForecast({...report,expireTime:25},20),[]);
  assert.throws(()=>activeForecast({...report,forecast:[{...window,bins:[{magnitude:4,probability:1.1}]}]},11));
});
test('Worker advertises compatibility and processes each reported viewport with valid USGS longitude requests',async t=>{
  t.mock.method(globalThis,'fetch',async(input:RequestInfo | URL)=>{
    const u=new URL(String(input));
    assert.ok(Number(u.searchParams.get('minlongitude'))<=Number(u.searchParams.get('maxlongitude')));
    return Response.json({features:[]});
  });
  const health=await (await app.request('/api/health')).json() as {features:string[]};
  assert.ok(health.features.includes(MODEL_CAPABILITY));
  for(const [bbox,step] of [['168.60000000000002,4.5,-49.799999999999955,49.7',5],['160.70000000000002,-2.4000000000000004,-42,57.5',5],['-180,-36.4,180,90',10]]) {
    const response=await app.request(`/api/predict?bbox=${bbox}&cellDeg=${step}&horizon=7&M0=4.5`);
    assert.equal(response.status,200);
    assert.ok(((await response.json()) as {cells:unknown[]}).cells.length>0);
  }
});

test('a selected site stays available after recentering until it leaves the viewport',()=>{
  const sites=Array.from({length:7},(_,i)=>quake(String(i),i*5));
  const ranked=rankActivityAreas(sites,world,[0,Infinity],now,true);
  const omitted=sites.find(s=>!ranked.some(r=>r.id===s.id))!;
  const selected=rankActivityAreas(sites,world,[0,Infinity],now,true,omitted.id);
  assert.equal(selected.length,ranked.length);
  assert.ok(selected.some(r=>r.id===omitted.id));
  assert.deepEqual(rankActivityAreas(sites,[-90,-30,-80,-20],[0,Infinity],now,true,omitted.id),[]);
});
