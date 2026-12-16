import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createVehicle} from '../src/vehicle.js';
import {createDriveFeedback,skidLevel} from '../src/drive-feedback.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async b=>{const v=new DataView(await b.arrayBuffer());return {width:v.getUint32(16),height:v.getUint32(20),close(){}}};
globalThis.ProgressEvent=class{constructor(type,d){this.type=type;Object.assign(this,d)}};
const glb=await readFile(new URL('../public/assets/cars/Pelagos_R_LOD0_v3.glb',import.meta.url));
const loadModel=()=>new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
const scene=new T.Scene(),input={throttle:0,brake:0,steer:0,handbrake:0};
const car=await createVehicle({scene,map:{spawn:{x:0,z:0,yaw:0}},input,loadModel});
const fx=createDriveFeedback({scene,software:true}),dt=1/60;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),deg=v=>v*180/Math.PI;
const round=v=>Math.round(v*100)/100, angle=v=>Math.atan2(Math.sin(v),Math.cos(v));
const sample=(throttle=0,steer=0,handbrake=0,brake=0)=>{
  Object.assign(input,{throttle,steer,brake,handbrake});
  car.update(dt);
  const v=car.snapshot();fx.update(dt,v,760);
  assert.ok([v.speedKmh,v.yaw,v.rpm,v.slipRad,v.yawRate,...v.wheels.flatMap(w=>[w.loadN,w.slipRad,w.slipPowerW,w.slipRatio,w.angle])].every(Number.isFinite));
  assert.equal(v.contacts,v.wheels.filter(w=>w.grounded).length);
  assert.equal(v.wheels.filter(w=>w.driven).map(w=>w.id).join(','),'RL,RR');
  return v;
};
const repeat=(n,t,s,h,b)=>{let a;for(let i=0;i<n;i++)a=sample(t,s,h,b);return a;};
test('Input is analog; RWD loads the rear under gas; smoke is absent under ordinary straight drive',()=>{
  const rest=repeat(45);
  const velocities=[], throttle=[.30,.55,.85];
  for(const g of throttle) {
    car.reset();const fired=repeat(145,g);velocities.push(fired.speedKmh);
    assert.ok(fired.rpm>1250&&fired.throttle>g-.02,JSON.stringify({g,rpm:fired.rpm}));
    assert.equal(fired.contacts,4);
    assert.ok(fired.wheels.every(w=>!(w.front&&w.forceN>100)));
    const sum=(e,front)=>e.wheels.filter(w=>w.front===front).reduce((a,w)=>a+w.loadN,0);
    const expected=g<.4?110:260;
    assert.ok(sum(fired,false)>sum(rest,false)+expected,`Rear load transfer under ${g}: ${sum(fired,false)-sum(rest,false)} N`);
    assert.ok(sum(fired,true)<sum(rest,true)-expected,`Front load drop under ${g}: ${sum(rest,true)-sum(fired,true)} N`);
    if(g<.9){assert.equal(fx.snapshot().smoke,0);assert.equal(fx.snapshot().marks,0);}
  }
  const drive=repeat(165,1), second=drive.driveGear;
  assert.ok(Number(second)>1);
  const decel=repeat(14,-1);
  assert.ok(decel.braking>.45&&decel.signedSpeedKmh>10&&decel.gear==='D');
  const reversing=repeat(305,-1);
  assert.equal(reversing.gear,'R');assert.ok(reversing.signedSpeedKmh<-19);
  assert.ok(velocities[0]+5<velocities[1]&&velocities[1]+1<velocities[2],velocities.join(', '));
  console.log('Launch speeds @ 2.42s (0.30, 0.55, 0.85 gas): '+velocities.map(round).join(', ')+' km/h');
});
test('Grounded slides in both directions persist under countersteer and settle after lift',()=>{
  for(const direction of [-1,1]){
    car.reset();
    let v=sample(),n=0;
    for(;n<400&&v.speedKmh<54;n++)v=sample(.90);
    assert.ok(v.speedKmh>=54,'A genuine running start is required');
    const previous=v.resets, entry=v.speedKmh, resetPosition=v;
    let maxSlip=0,maxStep=0,turn=0,step=0,best=0,smoking=0;
    const measurement=s=>{
      maxSlip=Math.max(maxSlip,Math.abs(deg(s.slipRad)));
      const dx=Math.hypot(s.x-v.x,s.z-v.z),dy=angle(s.yaw-v.yaw);turn+=dy;
      maxStep=Math.max(maxStep,dx);
      assert.ok(Math.abs(deg(dy))<4,'No angular snapping');
      step=Math.abs(s.slipRad)>=.21&&s.speedKmh>24&&s.contacts>=3?step+1:0;
      best=Math.max(best,step);
      if(s.wheels.some(w=>w.driven&&skidLevel(w)>.18)&&fx.snapshot().smoke>0)smoking++;
      assert.equal(s.resets,previous,'No automatic recovery used');
      v=s;
    };
    for(let k=0;k<24;k++)measurement(sample(.55,direction*.88,.84));
    for(let k=0;k<72;k++)measurement(sample(.74,clamp(-v.slipRad*1.60,-.88,.88)));
    assert.ok(maxSlip>18&&maxSlip<57,maxSlip.toFixed(2));
    assert.ok(best>=43,'Controlled slip window should exceed 0.7s, got '+best);
    assert.ok(smoking>=22&&fx.snapshot().marks>5,'Loaded affected tyres emit smoke and mark the road');
    for(let k=0;k<122;k++)measurement(sample(0,clamp(-v.slipRad*1.3,-.73,.73)));
    assert.ok(Math.abs(deg(v.slipRad))<2.8&&Math.abs(deg(v.yawRate))<4&&v.speedKmh>20);
    assert.ok(Math.abs(deg(turn))<115&&Math.abs(deg(angle(v.yaw-resetPosition.yaw)))<115);
    assert.ok(maxStep<.45,round(maxStep));
    assert.equal(fx.snapshot().smoke,0,'No persistent smoke after grip returns');
    console.log(JSON.stringify({direction,entryKmh:round(entry),peakSlipDeg:round(maxSlip),stableSlipSeconds:round(best*dt),
      smokingFrames:smoking,exitKmh:round(v.speedKmh),exitSlipDeg:round(deg(v.slipRad)),netTurnDeg:round(deg(turn)),maxStepMetres:round(maxStep)}));
  }
});

test('Long electronic handbrake input can release into grip with countersteer',()=>{
 for(const direction of [-1,1]){
    car.reset();
    let v=repeat(185,1), entry=v.speedKmh, peak=0, turn=0, over=0;
    assert.ok(entry>50&&entry<65,entry);
    const resets=v.resets;
    for(let n=0;n<220;n++){
      const t=n*dt, hold=.65, hand=t>=.20&&t<.20+hold, turnIn=t<.24+hold*.36;
      const steer=turnIn?direction*.78:t<1.6?clamp(v.yawRate*.34-v.slipRad*.76,-.80,.80):0;
      const a=sample(t<.19?.45:0,steer,+hand);
      const dy=deg(angle(a.yaw-v.yaw));turn+=dy;peak=Math.max(peak,Math.abs(deg(a.slipRad)));
      over+=Math.abs(a.slipRad)>.21&&a.speedKmh>18?1:0;v=a;
      assert.ok(Math.abs(dy)<4);assert.equal(a.resets,resets);
    }
    assert.ok(peak>24&&peak<54&&over>39,peak);
    assert.ok(Math.abs(turn)<99&&v.speedKmh>22&&Math.abs(deg(v.slipRad))<3&&v.contacts>=3);
    console.log('Held handbrake '.concat(direction,' entry ',round(entry),' km/h, exit ',round(v.speedKmh),' km/h, total turn ',round(turn),'°'));
 }
});
test('Slow graphics frame still marks real contact; long gaps and resets never join lines',()=>{
  const fixtureScene=new T.Scene(), f=createDriveFeedback({scene:fixtureScene,software:true});
  const o={speedKmh:66,yaw:0,yawRate:.5,throttle:.4,resets:0,wheels:[]};
  const wheel={id:'RL',grounded:true,loadN:3000,slipRad:.36,slipRatio:.32,slipPowerW:16000};
  const next=(x,z)=>{o.wheels=[{...wheel,point:{x,y:0,z}}];f.update(.1,o);};
  next(0,0);next(1.72,.13);assert.equal(f.snapshot().marks,3);
  next(40,20);assert.equal(f.snapshot().marks,3);
  o.resets++;next(1,9);assert.equal(f.snapshot().marks,3);
  f.dispose();
});
test('No airborne, static or cosmetic drift-button smoke',()=>{
  assert.equal(skidLevel({grounded:false,point:{x:0,y:0,z:0},loadN:2900,slipPowerW:99000,slipRad:1.9,slipRatio:1}),0);
  assert.equal(skidLevel({grounded:true,point:{x:0,y:0,z:0},loadN:3100,slipPowerW:71,slipRad:1.4,slipRatio:.55}),0);
  car.reset();for(let i=0;i<120;i++)sample(0,1,1);
  assert.equal(fx.snapshot().smoke,0);
  fx.dispose();car.dispose();
  assert.equal(scene.children.length,0);
});

