/** Coverage seam found in independent browser review. Check exact actual-mapped land collision. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildRoadSurfaces} from '../src/road-surfaces.js';
import {createVehicle} from '../src/vehicle.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async image=>{const v=new DataView(await image.arrayBuffer());assert.equal(v.getUint32(0),0x89504e47);return{width:v.getUint32(16),height:v.getUint32(20),close(){}}};
globalThis.ProgressEvent=class{constructor(type,d){this.type=type;Object.assign(this,d)}};
const map=JSON.parse(await readFile(new URL('../public/data/miami-v02.json',import.meta.url),'utf-8'));
const surface=buildRoadSurfaces(map,[]);
await RAPIER.init();
const world=new RAPIER.World({x:0,y:-9.81,z:0});
world.createCollider(RAPIER.ColliderDesc.trimesh(surface.land.vertices,surface.land.indices));
world.step();
function lands([x,z]){return !!world.castRay(new RAPIER.Ray({x,y:6,z},{x:0,y:-1,z:0}),12,true)}
const voidSamples=[[-700,1160],[-520,1340],[-750,1640],[-503,828],[-890,1919]];
const drySamples=[[-703,719],[-500,841],[-480,1160],[-480,1370],[-500,1925]];
for(const p of voidSamples){
  assert.equal(surface.inBounds(...p),false,'Off-map void: '+p);
  assert.equal(lands(p),false,'Off-map void has no ground: '+p);
  assert.throws(()=>surface.spawnSurface({x:p[0],z:p[1]}),/supported driving district/);
}
for(const p of drySamples){assert.equal(surface.inBounds(...p),true,'Land sample in coverage: '+p);assert.equal(lands(p),true,'Land collider: '+p);}
let probes=0,voids=0,wet=0;
for(let z=797.321;z<1940;z+=17.91)for(let x=-911.227;x<-350;x+=8.153){
  const inside=surface.inBounds(x,z), underwater=surface.wet(x,z);
  assert.equal(lands([x,z]),inside&&!underwater,`land boundary mismatch ${x},${z}`);
  voids+=Number(!inside);wet+=Number(inside&&underwater);probes++;
}
assert.ok(probes>4000&&voids>2800);
world.free();
const glb=await readFile(new URL('../public/assets/cars/Pelagos_R_LOD0_v3.glb',import.meta.url));
const loadModel=()=>new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
const scene=new THREE.Scene(),input={throttle:.6};
const car=await createVehicle({scene,map:{...map,spawn:{x:-480,z:1160,yaw:-Math.PI/2}},
  input,loadModel});
let recovery=null;
for(let j=0;j<900;j++){
  car.update(1/60);
  const s=car.snapshot();
  if(s.resets){recovery=s;break}
}
car.dispose();
assert.ok(recovery && recovery.resetReason==='district edge'&&Math.abs(recovery.x+480)<.5);
console.log(JSON.stringify({status:'pass',voidSamples,drySamples,probeCount:probes,offCoverageProbeCount:voids,knownWaterProbeCount:wet,recovery},null,2));

