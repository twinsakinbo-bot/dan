import {Vector3,Quaternion} from 'three';

// In the same SI units and 60 Hz fixed step as the chassis. Rapier supplies
// the road contacts and real spring loads; this module supplies only impulses
// in the road plane. No angle writes, angular velocity overrides or drift mode.
const MASS=1150, INERTIA=2.7, UP=new Vector3(0,1,0), REDLINE=7550, FINAL=3.89;
const RATIOS=[3.25,1.98,1.40,1.04,.84], REVERSE=3.1;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const progress=(a,b,v)=>clamp((v-a)/(b-a),0,1);
const approach=(v,x,rate,h)=>v+(x-v)*(1-Math.exp(-rate*h));
const reduce=(v,x)=>Math.sign(v)*Math.max(0,Math.abs(v)-x);
export function createPelagosDriving(specs,h){
  const w=specs.map(({id,front,radius})=>({id,front,radius,driven:!front,grounded:false,point:null,
    spinRadS:0,angle:0,slipRad:0,slipRatio:0,slipPowerW:0,loadN:0,forceN:0}));
  const q=new Quaternion(),v=new Vector3(),dir=new Vector3(),right=new Vector3(),normal=new Vector3(),
    offset=new Vector3(),ang=new Vector3(),speedAt=new Vector3(),temp=new Vector3(),j=new Vector3(),c=new Vector3();
  let gear=0,rpm=890,shift=0,throttle=0,slipRad=0,yawRate=0,handbrake=0,spinLoss=0,accelerator=0;
  function step(vc,body,{pedals,sign,service,drive,parked,handbrake:hand,velocity,rotation}){
    q.set(rotation.x,rotation.y,rotation.z,rotation.w);
    v.set(velocity.x,velocity.y,velocity.z);
    const vel=body.angvel();ang.set(vel.x,vel.y,vel.z);
    dir.set(0,0,1).applyQuaternion(q);
    right.set(1,0,0).applyQuaternion(q);
    let u=v.dot(dir), lateral=v.dot(right);
    slipRad=Math.atan2(lateral,Math.max(1.4,Math.abs(u)));
    yawRate=ang.dot(UP);
    c.copy(body.worldCom());
    throttle=clamp(pedals,0,1)*(1-.98*hand);
    accelerator=drive?throttle:0;
    // The electronic handbrake applies real rear brake torque, but sheds load
    // progressively once the car is well sideways, as a skid-limiting assist.
    // It never steers, rotates or moves the car. Steering still controls recovery.
    const slideRelief=1-.91*progress(.10,.43,Math.abs(slipRad));
    const eBrake=hand*slideRelief;
    handbrake=approach(handbrake,eBrake,eBrake>handbrake?16:14,h);
    shift=Math.max(0,shift-h);
    const wheelSpeed=(Math.abs(w[2].spinRadS)+Math.abs(w[3].spinRadS))*.5;
    // Coupling fades in through take-off; locked driveline tracks the driven
    // tyre speeds. Shift cut and gear ratios also affect the delivered torque.
    const coupling=progress(0,6.4,Math.abs(u));
    const rollingRpm=wheelSpeed*FINAL*9.5492966;
    let ratio=sign<0?REVERSE:RATIOS[gear];
    if(sign>0&&shift<=0){
      if(gear<4&&Math.abs(u)*RATIOS[gear]*FINAL/(w[2].radius)*9.5492966>6700){gear++;shift=.20;}
      else if(gear>0&&Math.abs(u)*RATIOS[gear]*FINAL/(w[2].radius)*9.5492966<2960){gear--;shift=.15;}
      ratio=RATIOS[gear];
    }else if(sign<0)gear=0;
    let targetRpm=(1-coupling)*(885+throttle*2730)+coupling*rollingRpm*ratio;
    targetRpm=clamp(targetRpm,875,REDLINE);
    rpm=approach(rpm,targetRpm,targetRpm>rpm?13:8,h);
    const bell=1-.25*((rpm-4700)/4300)**2;
    const limiter=1-progress(6900,REDLINE,rpm)*.94;
    // Mild longitudinal anti-wheelspin only when pointed mostly straight. Rear
    // power remains available in a slide; driver supplies all countersteer.
    const straight=1-progress(.075,.36,Math.abs(slipRad));
    const spinAssist=1-spinLoss*.52*straight;
    const axle=410*bell*limiter*accelerator**1.42*ratio*FINAL*.90*(shift>.035?.36:1)*spinAssist*sign;
    let slipMean=0;
    for(let i=0;i<4;i++){
      const m=w[i], n=m.front, r=m.radius;
      const on=vc.wheelIsInContact(i), spin0=m.spinRadS;
      m.grounded=on;
      const rollBrake=7+(parked?48:0), reverseGovernor=sign<0?1-progress(6.3,8.2,Math.abs(u)):1;
      const brake=rollBrake+(n?1840:1170)*service+(n?0:2600*handbrake);
      const uncapped=axle*.5*reverseGovernor;
      const burnout=.19*progress(.93,1,throttle)*(1-progress(2.8,6.9,Math.abs(u)));
      const heldGrip=m.loadN*1.19*r*(.91+burnout-.10*spinLoss);
      const gripTorque=Math.max(75,heldGrip);
      const torque=m.driven ? straight*clamp(uncapped,-gripTorque,gripTorque)+(1-straight)*uncapped : 0;
      let free=reduce(spin0+torque*h/INERTIA,brake*h/INERTIA);
      if(!on){
        m.spinRadS=clamp(free,-180,280);m.angle=(m.angle+m.spinRadS*h)%(2*Math.PI);
        m.point=null;m.slipRad=m.slipRatio=m.slipPowerW=m.loadN=m.forceN=0;continue;
      }
      const point=vc.wheelContactPoint(i);
      normal.copy(vc.wheelContactNormal(i)??UP).normalize();
      m.point=point;
      m.loadN=clamp(vc.wheelSuspensionForce(i)??0,0,9750);
      dir.set(0,0,1).applyAxisAngle(UP,vc.wheelSteering(i)??0).applyQuaternion(q);
      dir.addScaledVector(normal,-dir.dot(normal)).normalize();
      right.crossVectors(normal,dir).normalize();
      offset.subVectors(point,c);speedAt.copy(v).add(temp.crossVectors(ang,offset));
      const vx=speedAt.dot(dir), vy=speedAt.dot(right), k=free*r-vx;
      const beta=Math.atan2(vy,Math.max(2.15,Math.abs(vx)));
      const sratio=k/Math.max(2.3,Math.abs(vx),Math.abs(free*r));
      // Permit longitudinal compliance before sliding; estimate effective mass
      // from wheel inertia and chassis translation, then apply combined limit.
      let fx=k/(r*r/INERTIA+1/(.4*MASS))/h;
      m.slipRad=approach(m.slipRad,beta,6+Math.hypot(vx,vy)*1.5,h);
      let fy=-m.loadN*(n?1.23:1.16)*Math.tanh(m.slipRad*(n?6.4:5.9));
      // Never push laterally once moving back across the relaxation state.
      // Keep near-stationary tire forces bounded by patch speed/effective mass.
      fy=vy*fy>0?0:Math.sign(fy)*Math.min(Math.abs(fy),Math.abs(vy)*MASS*.23/h);
      const muX=n?1.19:1.24,muY=n?1.23:1.16;
      const slide=Math.max(progress(.13,.62,Math.abs(m.slipRad)),progress(.08,.65,Math.abs(sratio)));
      const kinetic=1-(n?.13:.21)*slide;
      const cap=m.loadN*kinetic;
      if(cap<1)fx=fy=0;
      else{
        const scale=Math.max(1,Math.hypot(fx/(muX*cap),fy/(muY*cap)));
        fx/=scale;fy/=scale;
      }
      free-=fx*r*h/INERTIA;
      m.spinRadS=clamp(free,-180,280);m.angle=(m.angle+m.spinRadS*h)%(2*Math.PI);
      m.slipRatio=clamp((m.spinRadS*r-vx)/Math.max(2.3,Math.abs(m.spinRadS*r),Math.abs(vx)),-1,1);
      m.slipPowerW=Math.abs(fx*(m.spinRadS*r-vx))+Math.abs(fy*vy);
      m.forceN=fx;
      if(m.driven)slipMean+=Math.max(0,sign*m.slipRatio)*.5;
      j.copy(dir).multiplyScalar(fx*h).addScaledVector(right,fy*h);
      body.applyImpulseAtPoint(j,point,true);
    }
    spinLoss=approach(spinLoss,progress(.10,.54,slipMean),7,h);
  }
  function reset(){
    gear=0;rpm=890;shift=0;throttle=0;slipRad=0;yawRate=0;handbrake=0;spinLoss=0;accelerator=0;
    for(const m of w)Object.assign(m,{spinRadS:0,angle:0,point:null,grounded:false,slipRad:0,slipRatio:0,slipPowerW:0,loadN:0,forceN:0});
  }
  function settle(vc){
    for(let i=0;i<w.length;i++){
      w[i].grounded=vc.wheelIsInContact(i);w[i].loadN=vc.wheelSuspensionForce(i)??0;
      w[i].point=w[i].grounded?vc.wheelContactPoint(i):null;
    }
  }
  const rotation=i=>w[i].angle;
  const sideslip=()=>slipRad;
  function snapshot(sign){
    return {rpm,driveGear:sign<0?'R':String(gear+1),throttle,slipRad,yawRate,shifting:shift>0,
      wheels:w.map(m=>({...m,point:m.point?{...m.point}:null}))};
  }
  return {step,reset,settle,rotation,sideslip,snapshot};
}

