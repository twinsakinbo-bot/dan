import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {createRace} from '../src/race.js';
const map=JSON.parse(await readFile(new URL('../public/data/downtown-miami.json',import.meta.url)));
const first=map.checkpoints[0];
function setup(){
  const p=new T.Vector3(map.spawn.x,0,map.spawn.z), scene=new T.Scene();
  const race=createRace({scene,map,playerPosition:p});
  return {p,race,scene};
}
test('real district course: stationary start, all gates, frozen finish, restart, toggle and disposal',()=>{
  const {p,race,scene}=setup();
  assert.equal(race.snapshot().mode,'free');race.interact();race.update(2);
  assert.equal(race.snapshot().elapsed,0);
  const gate=race.snapshot().target;gate.x+=123;assert.equal(race.snapshot().target.x,first.x);
  for(const [i,c] of map.checkpoints.entries()){
    const to=new T.Vector3(c.x,0,c.z), count=Math.ceil(p.distanceTo(to)/3);
    for(let j=count;j>0;j--){p.lerp(to,1/j);race.update(.1);}
    assert.equal(race.snapshot().clearedCount,i+1);
  }
  const result=race.snapshot();assert.equal(result.mode,'finished');assert.ok(result.elapsed>0);
  race.update(.1);assert.equal(race.snapshot().elapsed,result.elapsed);
  race.restart();assert.equal(race.snapshot().nextGateIndex,0);assert.equal(race.snapshot().best,result.elapsed);
  race.interact();assert.equal(race.snapshot().mode,'free');race.dispose();race.dispose();assert.equal(scene.children.length,0);
});
test('reject skipping, ignore a teleport, detect crossing at either edge of a long frame',()=>{
  const {p,race}=setup();
  race.interact();const outOfOrder=map.checkpoints[1];p.set(outOfOrder.x,0,outOfOrder.z);race.update(.016);
  assert.equal(race.snapshot().clearedCount,0);
  p.set(first.x-12,0,first.z);race.update(.01);assert.equal(race.snapshot().clearedCount,0);
  p.set(first.x+12,0,first.z);race.update(.25);assert.equal(race.snapshot().clearedCount,1);
  race.update(.1);assert.equal(race.snapshot().clearedCount,1);
});

