import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import { createVehicle } from '../src/vehicle.js';
import { buildCity } from '../src/city.js';
import { createRace } from '../src/race.js';
import { validateMap } from '../src/map.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{
  const h=new DataView(await blob.arrayBuffer());
  assert.equal(h.getUint32(0),0x89504e47);
  return {width:h.getUint32(16),height:h.getUint32(20),close(){}};
};
globalThis.ProgressEvent=class { constructor(type,d){this.type=type;Object.assign(this,d);} };
const bytes=await readFile(new URL('../public/assets/cars/Pelagos_R_LOD0_v3.glb',import.meta.url));
const loadModel=()=>new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const map=validateMap(JSON.parse(await readFile(new URL('../public/data/'+(process.env.BV_MAP_FILE??'miami-v02.json'),import.meta.url),'utf8')));
const scene=new THREE.Scene(), city=buildCity({scene,map});
const input={throttle:0,steer:0,brake:0,handbrake:0};
const car=await createVehicle({scene,map,colliders:city.colliders,deckSurfaces:city.deckSurfaces,input,loadModel});
assert.equal(car.snapshot().contacts,4);
assert.ok(city.colliders.length>100);
const race=createRace({scene,map,playerPosition:car.position});
assert.equal(race.interact().mode,'running');
const path=map.route, ends=[], seg=[];
let routeLength=0;
for(let i=1;i<path.length;i++) {
  const [x,z]=path[i-1], dx=path[i][0]-x, dz=path[i][1]-z, l=Math.hypot(dx,dz);
  if(l<1e-4)continue;
  seg.push({x,z,dx,dz,l,begin:routeLength});
  routeLength+=l;ends.push(routeLength);
}
const cap=(v,a,b)=>Math.min(b,Math.max(a,v));
const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
function at(d) {
  const j=ends.findIndex(x=>x>=d); if(j<0)return path.at(-1);
  const s=seg[j],u=cap((d-s.begin)/s.l,0,1); return [s.x+u*s.dx,s.z+u*s.dz];
}
let waypoint=0, progress=0, nearest0=0, lapTime=null, maxSpeed=0, maxLateralError=0;
const checkpoints=[];
for(let k=1;k<=60*250;k++){
  const s=car.snapshot();
  let nearest=nearest0,close=Infinity,projected=progress;
  for(let j=Math.max(0,nearest0-1);j<Math.min(nearest0+8,seg.length);j++){
    const q=seg[j],u=cap(((s.x-q.x)*q.dx+(s.z-q.z)*q.dz)/(q.l*q.l),0,1);
    const distance=Math.hypot(s.x-q.x-u*q.dx,s.z-q.z-u*q.dz);
    if(distance<close){nearest=j;close=distance;projected=q.begin+q.l*u;}
  }
  nearest0=Math.max(nearest0,nearest); progress=Math.max(progress,projected); 
  maxLateralError=Math.max(maxLateralError,close);

  const peek=cap(3.4+s.speedMps*.52,4.3,16);
  const tgt=at(Math.min(routeLength,progress+peek));
  const requested=Math.atan2(tgt[0]-s.x,tgt[1]-s.z);
  const err=angle(requested,s.yaw);
  const first=Math.atan2(seg[nearest].dx,seg[nearest].dz);
  const next=seg[Math.min(nearest+1,seg.length-1)];
  const sharper=Math.abs(angle(first,Math.atan2(next.dx,next.dz)));
  let limit=13.5;
  const room=ends[nearest]-progress;
  if(sharper>.60&&room<28)limit=Math.min(13.5,5.4+Math.max(0,room-4)*.31);
  if(Math.abs(err)>.37)limit=6.7;
  input.steer=cap(-err*1.9,-1,1);
  input.throttle=cap((limit-s.speedMps)*.51,0,.9);
  input.brake=cap((s.speedMps-limit-.5)*.39,0,.89);
  car.update(1/60);race.update(1/60);
  const tracker=race.snapshot();
  if(tracker.clearedCount>waypoint){waypoint=tracker.clearedCount;checkpoints.push({gate:waypoint,t:k/60,speedKmh:s.speedKmh})}
  if(tracker.mode==='finished'){lapTime=tracker.elapsed;break}
  assert.equal(s.resets,0,`unexpected reset at ${k/60}s`);
  maxSpeed=Math.max(maxSpeed,s.speedKmh);
}
const final=car.snapshot(), result={cityColliders:city.colliders.length,routeLength,lapTime,checkpoints,maxLateralError,maxSpeed,final,race:race.snapshot()};
console.log(JSON.stringify(result,null,2));
assert.equal(race.snapshot().mode,'finished');
race.dispose();car.dispose();city.dispose();
assert.equal(waypoint,map.checkpoints.length,'Scripted QA lap must cross all actual city gates in order');
assert.ok(lapTime<200 && routeLength>1300 && maxSpeed>32 && maxLateralError<9);

