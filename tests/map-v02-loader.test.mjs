import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadMap,MAP_URL,LANDMARKS_URL,validateMap} from '../src/map.js';
const fromPublic = name => JSON.parse(readFileSync(new URL('../public/data/'+name,import.meta.url),'utf8'));
const v2=fromPublic('miami-v02.json');
const old=fromPublic('downtown-miami.json');
const fixtures = {'/data/miami-v02.json':v2,'/data/brickell-landmarks.json':fromPublic('brickell-landmarks.json')};
test('default requests only the isolated map and same-origin landmark facts',async()=>{
 const original=globalThis.fetch, hits=[];
 try{
  globalThis.fetch=async(url,options)=>{
   hits.push(String(url));
   const u=new URL(url);
   assert.equal(u.origin,MAP_URL.origin);
   assert.equal(options.credentials,'same-origin');
   assert.ok(Object.hasOwn(fixtures,u.pathname));
   return {ok:true,json:async()=>fixtures[u.pathname]};
  };
  const m=await loadMap();
  assert.deepEqual(hits,[MAP_URL.href,LANDMARKS_URL.href]);
  assert.deepEqual(m.checkpoints,old.checkpoints);
  assert.deepEqual(m.route,old.route);
  assert.deepEqual(m.spawn,old.spawn);
  assert.equal(m.landmarks.length,3);
  assert.ok(m.landmarks.every(l=>m.buildings.some(b=>l.buildingId===b.id)));
  assert.equal(m.roads.filter(r=>Array.isArray(r.elevations)).length,11);
 }finally{globalThis.fetch=original;}
});
test('source-only v0.1 and v0.2 remain compatible; bad coordinates or bounds rejected',()=>{
 assert.equal(validateMap(old),old);
 assert.equal(validateMap(v2),v2);
 assert.throws(()=>validateMap({...v2,spawn:{...v2.spawn,x:NaN}}));
 assert.throws(()=>validateMap({...v2,bounds:{...v2.bounds,maxZ:v2.bounds.minZ}}));
});
