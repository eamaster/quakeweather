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
