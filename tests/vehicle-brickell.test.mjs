/* Test unmodified city/map/vehicle on both verified OSM Brickell carriageways. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildCity} from '../src/city.js';
import {buildRoadSurfaces} from '../src/road-surfaces.js';
import {createVehicle} from '../src/vehicle.js';
import {validateMap} from '../src/map.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async image=>{const v=new DataView(await image.arrayBuffer());assert.equal(v.getUint32(0),0x89504e47);return{width:v.getUint32(16),height:v.getUint32(20),close(){}}};
globalThis.ProgressEvent=class{constructor(type,d){this.type=type;Object.assign(this,d)}};
const raw=JSON.parse(await readFile(new URL('../public/data/miami-v02.json',import.meta.url),'utf-8'));
const map=validateMap(raw);
const scene=new THREE.Scene(), city=buildCity({scene,map});
const topology=buildRoadSurfaces(map,city.deckSurfaces);
if(!city.deckSurfaces.length) {
  console.log(JSON.stringify({status:'not-exercised',reason:'No accepted bridge deck in the active map artifact yet; shoreline remains non-drivable.'}));
  process.exit(0);
}
const chains={
  northbound:'86302448 293375992 992945511 992945514 42599476 42601224'.split(' '),
  southbound:'213240950 587326342 128504278 992945513 992945512 42599444 132683100'.split(' ')
};
if(process.env.BV_BRIDGE_ROUTE)Object.assign(chains,JSON.parse(process.env.BV_BRIDGE_ROUTE));
const glb=await readFile(new URL('../public/assets/cars/Pelagos_R_LOD0_v3.glb',import.meta.url));
const loadModel=()=>new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
const cover=map.roads.filter(r=>r.elevations).map(r=>String(r.osmWay??r.id));
const wrap=(delta)=>Math.atan2(Math.sin(delta),Math.cos(delta));
const cap=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const results={status:'tested',deckTriangles:topology.deckCount,landTriangles:topology.land.indices.length/3,rails:city.counts.bridgeRailColliders,drives:[]};
for(const [dir,ids] of Object.entries(chains)){
  const roads=ids.map(id=>map.roads.find(r=>String(r.osmWay??r.id)===String(id)));
  assert.ok(roads.every(Boolean),dir+' not present as an exact OSM chain; profile ways loaded '+cover.join(','));
  const points=[];
  for(let i=0;i<roads.length;i++){
    let ps=roads[i].points;
    const gap=points.length?Math.min(distance(points.at(-1),ps[0]),distance(points.at(-1),ps.at(-1))):0;
    assert.ok(gap<.14,dir+' disconnected by '+gap+' m at OSM '+ids[i]);
    if(points.length&&distance(points.at(-1),ps.at(-1))<distance(points.at(-1),ps[0]))ps=[...ps].reverse();
    points.push(...(points.length?ps.slice(1):ps));
  }
  const segs=[],ends=[];
  let length=0;
  for(let j=1;j<points.length;j++){
    const [x,z]=points[j-1],dx=points[j][0]-x,dz=points[j][1]-z,l=Math.hypot(dx,dz);
    if(l<.08)continue;
    segs.push({x,z,dx,dz,l,begin:length});length+=l;ends.push(length);
  }
  function sample(d){
    const j=ends.findIndex(x=>x>=d);
    if(j<0)return points.at(-1);
    const s=segs[j],u=cap((d-s.begin)/s.l,0,1);
    return [s.x+u*s.dx,s.z+u*s.dz];
  }
  const s0=sample(.6),f0=sample(2.4);
  const surface=topology.deckAt(...s0);
  const spawn={x:s0[0],z:s0[1],yaw:Math.atan2(f0[0]-s0[0],f0[1]-s0[1]),...(surface?.y>.1?{y:surface.y,roadId:surface.roadId}:{})};
  const input={throttle:0,steer:0,brake:0,handbrake:0};
  const car=await createVehicle({scene,map:{...map,spawn},colliders:city.colliders,deckSurfaces:city.deckSurfaces,input,loadModel});
  let wet=0,deck=0,maxBodyY=0,maxDist=0,i0=0,best=0,t=0,wetFirst=null,wetLast=null,minBelowDeck=Infinity,maxAboveDeck=-Infinity,flatWet=0;
  for(t=1;t<=60*125;t++){
    const q=car.snapshot();
    assert.equal(q.resets,0,`${dir} unexpected reset at ${t/60}s ${q.x},${q.z}: ${q.resetReason}`);
    let close=Infinity,progress=best,index=i0;
    for(let i=Math.max(0,i0-1);i<Math.min(segs.length,i0+8);i++){
      const p=segs[i],u=cap(((q.x-p.x)*p.dx+(q.z-p.z)*p.dz)/(p.l*p.l),0,1),d=Math.hypot(q.x-p.x-u*p.dx,q.z-p.z-u*p.dz);
      if(d<close){close=d;progress=p.begin+u*p.l;index=i}
    }
    maxDist=Math.max(maxDist,close);best=Math.max(best,progress);i0=Math.max(i0,index);
    maxBodyY=Math.max(maxBodyY,q.y);
    if(topology.wet(q.x,q.z)){
      wet++;
      if(q.deckContacts>=2)deck++;
      if(q.y<.4)flatWet++;
      const surface=topology.deckAt(q.x,q.z,{targetY:q.y});
      if(surface){ const dy=q.y-surface.y;minBelowDeck=Math.min(minBelowDeck,dy);maxAboveDeck=Math.max(maxAboveDeck,dy) }
      wetFirst??=t/60;wetLast=t/60;
    }
    if(best>=length-3)break;
    const target=sample(Math.min(length,best+cap(3.2+.6*q.speedMps,4.5,9)));
    const steering=wrap(Math.atan2(target[0]-q.x,target[1]-q.z)-q.yaw);
    let speed=Math.abs(steering)>.24?7.2:10.9;
    if(length-best<15)speed=Math.min(speed,6.2);
    input.steer=cap(-steering*2.1,-1,1);
    input.throttle=cap((speed-q.speedMps)*.60,0,.90);
    input.brake=cap((q.speedMps-speed-.3)*.41,0,.88);
    car.update(1/60);
  }
  const final=car.snapshot();
  assert.ok(best>=length-3,`${dir} unable to finish: ${best.toFixed(2)} / ${length.toFixed(2)}, pos ${final.x}, ${final.z}`);
  assert.ok(wet>180&&deck>.94*wet&&flatWet===0,`${dir} wet/deck samples ${wet}/${deck}, fake flat water steps ${flatWet}`);
  assert.ok(maxBodyY>3&&maxDist<2.65,`${dir} expected elevation and centreline: ${maxBodyY}/${maxDist}`);
  assert.ok(minBelowDeck>-.45&&maxAboveDeck<.55);
  results.drives.push({dir,ids,routeLengthM:length,drivenRouteM:best,simSeconds:t/60,wetTicks:wet,deckTicksOverWater:deck,fakeFlatWaterFrames:flatWet,peakBodyHeightM:maxBodyY,maxCenterlineErrorM:maxDist,minBodyVsDeckM:minBelowDeck,maxBodyVsDeckM:maxAboveDeck,wetFirst,wetLast,final});
  car.dispose();
}
city.dispose();
console.log(JSON.stringify(results,null,2));

