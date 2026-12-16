import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {buildCity} from '../src/city.js';
const S=()=>new T.Scene();
const synthetic=()=>({
  bounds:{minX:-75,maxX:75,minZ:-65,maxZ:65},
  water:[{points:[[-73,-18],[73,-18],[73,18],[-73,18]]}],
  roads:[
    {id:'land-n',points:[[0,-63],[0,-50]],width:8},
    {id:'approach-n',points:[[0,-50],[0,-42],[0,-18]],elevations:[0,.6,3.7],width:8},
    {id:'span',points:[[0,-18],[.8,0],[0,18]],elevations:[3.7,4.4,3.7],bridge:true,driveable:true, width:8},
    {id:'approach-s',points:[[0,48],[0,30],[0,18]],elevations:[0,1.6,3.7],width:8},
    {id:'land-s',points:[[0,48],[0,63]],width:8},
    {id:'non-driveable',points:[[16,-49],[16,0],[16,48]],elevations:[0,4,0],driveable:false,bridge:true,width:7}
  ],
  buildings:[{id:'courthood',points:[[-23,-58],[-9,-58],[-9,-42],[-23,-42]],height:10,holes:[[[-22,-55],[-13,-55],[-13,-46],[-22,-46]]]}]
});
const V=a=>new T.Vector3(...a);
const norm=(a,b,c)=>V(b).sub(V(a)).cross(V(c).sub(V(a)));
const close=(x,y,tol=.001)=>Math.abs(x-y)<=tol;
function reportGeometry(c){
  assert.ok(c.deckSurfaces.every(q=>{
    const n1=norm(q.a,q.b,q.c),n2=norm(q.a,q.c,q.d);
    return n1.y>.002&&n2.y>.002&&n1.normalize().y>.96&&n2.normalize().y>.96;
  }));
  assert.equal(c.counts.deckSurfaces,c.deckSurfaces.length);
  assert.equal(c.colliders.filter(c=>Number.isFinite(c.y)).length, c.counts.bridgeRailColliders);
}
function at(q,t){const r=new T.Raycaster(new T.Vector3(t[0],55,t[1]),new T.Vector3(0,-1,0),0,65);return r.intersectObjects(q,false)[0];}
test('bound ship river fixture: exact tops, grade/flat transitions, reverse way joins, and rail keep-out',()=>{
  const c=buildCity({scene:S(),map:synthetic()});reportGeometry(c);
  assert.equal(c.deckSurfaces.length,6);
  assert.ok(!c.deckSurfaces.some(q=>q.roadId==='non-driveable'));
  const surf=c.root.children.filter(m=>m.name.startsWith('BV city road/'));
  assert.ok(close(at(surf,[.8,0]).point.y,4.403));
  const paths=['approach-n','span','approach-s'];
  assert.ok(close(at(surf,[0,-50]).point.y,.003));
  assert.ok(close(at(surf,[0,48]).point.y,.003));
  const bridge0=c.deckSurfaces.find(q=>q.roadId===paths[0]&&q.d[1]>3);
  const bridge1=c.deckSurfaces.find(q=>q.roadId===paths[1]);
  assert.ok(V(bridge0.d).distanceTo(V(bridge1.a))<1e-6);
  assert.ok(V(bridge0.c).distanceTo(V(bridge1.b))<1e-6);
  const bridge2=c.deckSurfaces.find(q=>q.roadId===paths[1]&&q.d[2]>16);
  const bridge3=c.deckSurfaces.find(q=>q.roadId===paths[2]&&q.d[2]>16&&q.d[2]<19);
  assert.ok(V(bridge2.d).distanceTo(V(bridge3.c))<1e-6);
  assert.ok(V(bridge2.c).distanceTo(V(bridge3.d))<1e-6);
  for(const o of c.colliders.filter(q=>Number.isFinite(q.pitch)))assert.ok(Math.abs(o.x)>3.1&&Math.abs(o.pitch)<.22);
  c.dispose();
});
test('invalid profiles are rejected without attaching partial scene nodes',()=>{
  const bad=synthetic(),scene=S();
  bad.roads[1].elevations=[0,25,35];
  assert.throws(()=>buildCity({scene,map:bad}),/slope/);
  bad.roads[1].elevations=[0,25];
  assert.throws(()=>buildCity({scene,map:bad}),/Malformed/);
  assert.equal(scene.children.length,0);
});
test('current runtime map builds and can be unloaded',()=>{
  const map=JSON.parse(fs.readFileSync(new URL('../public/data/downtown-miami.json',import.meta.url)));
  const scene=S(),t=performance.now(),c=buildCity({scene,map});reportGeometry(c);
  assert.equal(c.counts.roads,map.roads.length);
  assert.equal(c.counts.buildings,map.buildings.length);
  assert.ok(c.counts.triangles<1.35e6,JSON.stringify(c.counts));
  assert.ok(c.counts.meshes<470,JSON.stringify(c.counts));
  if(map.roads.some(o=>o.elevations?.some(y=>y>.02)&&o.driveable!==false))assert.ok(c.deckSurfaces.length>4);
  console.log(JSON.stringify({buildMs:performance.now()-t,...c.counts}));
  c.dispose();assert.equal(scene.children.length,0);
});
test('real Brickell expansion: exact shared grade, parked ground, landmark identities and ray selection',()=>{
  const map=JSON.parse(fs.readFileSync(new URL('../public/data/miami-v02.json',import.meta.url)));
  const scene=S(),t=performance.now(),c=buildCity({scene,map});
  c.root.updateMatrixWorld(true);
  reportGeometry(c);
  assert.equal(c.counts.buildings,map.buildings.length);
  assert.equal(c.deckSurfaces.length,136);
  assert.ok(c.counts.triangles<1.25e6);
  const roof=Math.max(...c.deckSurfaces.flatMap(({a,b,c,d})=>[a[1],b[1],c[1],d[1]]));
  assert.ok(roof>=6.27&&roof<6.30);
  assert.equal(c.landmarks.length,2);
  const roads=c.root.children.filter(m=>m.name.startsWith('BV city road/'));
  for(const q of c.deckSurfaces) {
    const mid=V(q.a).add(V(q.c)).multiplyScalar(.5);
    const hit=at(roads,[mid.x,mid.z]);
    assert.ok(hit&&Math.abs(hit.point.y-mid.y)<.002,`Visible deck differs from collider at ${mid.toArray()}`);
  }
  const picks=c.landmarks.map(po=>{
    const cr=po.id==='panorama-tower'?[po.x+.82,po.z-2.1]:[po.x,po.z];
    const ray=new T.Raycaster(new T.Vector3(cr[0],po.heightM+8,cr[1]),new T.Vector3(0,-1,0),0,30);
    return c.pickLandmark(ray)?.id;
  });
  assert.deepEqual(picks.slice().sort(),['freedom-tower','panorama-tower']);
  const miss=new T.Raycaster(new T.Vector3(-740,20,1740),new T.Vector3(0,-1,0));
  assert.equal(c.pickLandmark(miss),null);
  console.log(JSON.stringify({brickell:true,buildMS:performance.now()-t,peakDeckRenderM:roof,validatedCityRayMatches:c.deckSurfaces.length,landmarkSelections:picks,count:c.counts}));
  c.dispose();
});
