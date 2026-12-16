import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createVehicle} from '../src/vehicle.js';
import {buildCity} from '../src/city.js';
import {buildRoadSurfaces} from '../src/road-surfaces.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{const d=new DataView(await blob.arrayBuffer());assert.equal(d.getUint32(0),0x89504e47);return {width:d.getUint32(16),height:d.getUint32(20),close(){}}};
globalThis.ProgressEvent=class{constructor(type,d){this.type=type;Object.assign(this,d)}};
const bytes=await readFile(new URL('../public/assets/cars/Pelagos_R_LOD0_v3.glb',import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),'780466df35536832f3fe2bf5768940bf3bd31affa023c068f733a32964d99dc0');
const loadModel=()=>new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const spawn={x:0,z:0,yaw:0},bounds={minX:-60,maxX:60,minZ:-16,maxZ:101};
const water=[{points:[[-72,22],[71,19],[72,47],[-71,48]],holes:[[[26,29],[37,29],[37,38],[26,38]]]},
  {points:[[20,28],[22,44],[34,43],[32,32]],holes:[]}];
const map={spawn,bounds,water,roads:[{bridge:true,width:7,points:[[0,10],[0,45]]}]};
const scene=new THREE.Scene();
const touch={throttle:.50,brake:0,steer:0,handbrake:0};
const base=buildRoadSurfaces(map,[]);
assert.equal(base.deckCount,0);
assert.throws(()=>base.spawnSurface({x:0,z:35}),/verified bridge deck/);
await RAPIER.init();
const w=new RAPIER.World({x:0,y:-9.81,z:0});
w.createCollider(RAPIER.ColliderDesc.trimesh(base.land.vertices,base.land.indices));
w.step();
let probes=0,openWater=0,landHits=0;
for(let z=-11.133;z<100;z+=1.191)for(let x=-59.673;x<60;x+=1.711){
  const got=!!w.castRay(new RAPIER.Ray({x,y:10,z},{x:0,y:-1,z:0}),20,true);
  const wet=base.wet(x,z);
  assert.equal(got,!wet,`shore geometry witness at ${x},${z}`);
  probes++;if(wet)openWater++;else landHits++;
}
w.free();
assert.ok(openWater>500 && landHits>4000);
const samples=[[8,0],[19,1.527],[29,3.2],[42,3.2],[52,1.527],[65,0]];
const sceneMap={...map,roads:[{id:'survey-span',highway:'tertiary',bridge:true,layer:1,width:7,points:samples.map(([z,y])=>[0,z]),elevations:samples.map(([z,y])=>y)}]};
const city=buildCity({scene,map:sceneMap});
const deckSurfaces=city.deckSurfaces;
assert.equal(deckSurfaces.length,5);
assert.ok(city.counts.bridgeRailColliders>10);
assert.ok(base.wet(0,35));assert.ok(Math.abs(buildRoadSurfaces(map,deckSurfaces).deckAt(0,35).y-3.203)<1e-6);
const v=await createVehicle({scene,map:sceneMap,deckSurfaces,colliders:city.colliders,input:touch,loadModel});
let min=Infinity,max=-Infinity,wetSteps=0,settled=0,centerSpanSteps=0,centerSpanSettled=0,far=null,deckMax=0;
for(let i=0;i<1200;i++){
  const t=v.snapshot();
  touch.throttle=Math.max(0,Math.min(.55,(9-t.speedMps)*.6));
  touch.brake=Math.max(0,Math.min(.8,(t.speedMps-9.3)*.45));
  v.update(1/60);
  const q=v.snapshot();
  min=Math.min(q.contacts,min);max=Math.max(q.y,max);
  if(base.wet(q.x,q.z)){wetSteps++;deckMax=Math.max(deckMax,q.deckContacts);
    assert.ok(q.y>1.15,`underwater/fake flat driving height ${q.y}`);
    if(q.deckContacts>=3)settled++;
    if(q.z>32.7&&q.z<39.7){centerSpanSteps++;if(q.deckContacts>=3)centerSpanSettled++;}
  }
  assert.equal(q.resets,0);
  if(q.z>70){far=q;break}
}
assert.ok(far&&far.contacts===4&&Math.abs(far.y)<.2&&max>3&&deckMax===4);
assert.ok(centerSpanSteps>41&&centerSpanSettled>=centerSpanSteps*.985,`unexpected mid-span contact loss ${centerSpanSettled} of ${centerSpanSteps}`);
assert.ok(settled>wetSteps*.88,'Expected short axle transition at each waterline');
const profile=v.surfaceInfo;
v.dispose();
const unsupported=await createVehicle({scene,map,input:()=>({throttle:.65}),loadModel});
let recovery=null;
for(let j=0;j<480;j++){
  unsupported.update(1/60);
  const q=unsupported.snapshot();
  if(q.resets) {recovery=q;break}
}
assert.ok(recovery&&recovery.resetReason==='shoreline','OSM bridge tag alone is not driveable');
unsupported.dispose();

const respawnMap={...sceneMap,spawn:{x:.9,z:35,y:3.203,roadId:'survey-span',yaw:Math.PI/2}};
const res=await createVehicle({scene,map:respawnMap,deckSurfaces,colliders:city.colliders,input:()=>({throttle:.65}),loadModel});
const start=res.snapshot();
assert.ok(start.y>3&&start.deckContacts===4);
for(let j=0;j<210;j++)res.update(1/60);
const side=res.snapshot();
assert.ok(side.x>1.1&&side.x<2.4&&side.y>3&&side.resets===0,'Elevated rail prevents falling off deck');
res.reset();
const restored=res.snapshot();
assert.ok(Math.abs(restored.x-.9)<.11&&Math.abs(restored.z-35)<.11&&restored.deckContacts===4&&restored.y>3);
res.dispose();city.dispose();
console.log(JSON.stringify({scope:'Generated branch fixture; not actual Brickell acceptance',openWater,landHits,probes,profile,minimumContacts:min,peakBodyY:max,wetSteps,settledWetSteps:settled,centerSpanSteps,centerSpanSettled,far,recovery,start,side,restored},null,2));


