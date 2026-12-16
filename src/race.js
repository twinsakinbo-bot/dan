import * as THREE from 'three';

// A lap follows the map's ordered downstream gates, including its final return
// to spawn. No browser globals or car control: main owns pause and spawn reset.
// snapshot(): {mode:'free'|'running'|'finished', lap, totalLaps, checkpoint
// (1-based), nextGateIndex (0-based or null), clearedCount, totalCheckpoints,
// elapsed, best (seconds or null), target:{x,z,name,...}|null, distance,
// prompt, routeName, routeLength, started, splitAge}. Returned points are copies.
const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export function createRace({scene,map,playerPosition}) {
  if (!scene || !map?.checkpoints?.length || !playerPosition) throw new Error('Incomplete route setup');
  const checkpoints=map.checkpoints.map((p,i)=>{
    const last=map.checkpoints[i-1] ?? map.spawn;
    const yaw=Number.isFinite(p.yaw) ? p.yaw : Math.atan2(p.x-last.x,p.z-last.z);
    return {...p, yaw, radius:Math.max(5.5, Math.min(10,(p.width||11)*.5+1.6))};
  });
  const end=checkpoints.length, start=map.spawn, last=new THREE.Vector3();
  const routeName=map.routeName || 'Downtown circuit';
  const marker=new THREE.Group(); marker.name='Bayfront • active gate';marker.visible=false;scene.add(marker);
  const pieces=[], box=new THREE.BoxGeometry(), line=new THREE.MeshBasicMaterial({color:0xe2ff4a,toneMapped:false}),
        inset=new THREE.MeshBasicMaterial({color:0x10242d,toneMapped:false}),
        mist=new THREE.MeshBasicMaterial({color:0xddff44,toneMapped:false,transparent:true,opacity:.25,depthWrite:false});
  function piece(material,x,y,z,w,h,d,angle=0) {
    const m=new THREE.Mesh(box,material);
    m.position.set(x,y,z);m.rotation.z=angle;m.scale.set(w,h,d);marker.add(m);return m;
  }
  const band=piece(mist,0,.078,0,1,.012,1.9);
  const border=piece(line,0,.085,.88,1,.014,.095);
  for (const side of [-1,1]) {
    pieces.push([side,piece(line,0,2.31,0,.22,4.55,.22)]);
    pieces.push([side,piece(inset,0,.565,0,.245,.95,.25)]);
    pieces.push([side,piece(mist,0,3.5,0,.52,6.9,.52)]);
  }
  const pointer=[-1,1].map(s=>piece(line,s*.52,5.15,0,1.34,.32,.15,s*.56));
  let mode='free', started=false, elapsed=0, index=0, best=null, splitAge=99,disposed=false;
  const pos=()=>typeof playerPosition==='function'?playerPosition():playerPosition;
  function setGate(){
    const c=checkpoints[index];marker.visible=mode==='running'&&!!c;
    if(!marker.visible)return;
    marker.position.set(c.x,0,c.z);marker.rotation.y=c.yaw;
    for(const [side,m] of pieces)m.position.x=side*c.radius;
    border.scale.x=band.scale.x=c.radius*2;
    line.color.set(index===end-1?0xffffff:0xe2ff4a);
  }
  function begin(timed=true){
    mode=timed?'running':'free';index=0;elapsed=0;started=false;splitAge=99;
    last.copy(pos()); setGate();
  }
  function interact(){if(!disposed)begin(mode==='free');return snapshot();}
  function restart(){if(!disposed)begin(mode!=='free');return snapshot();}
  function update(dt){
    if(disposed||mode!=='running'||!Number.isFinite(dt)||dt<=0)return;
    const p=pos(), c=checkpoints[index];
    if(!Number.isFinite(p.x)||!Number.isFinite(p.z))return;
    const dx=p.x-last.x,dz=p.z-last.z, step=Math.hypot(dx,dz);
    // An unannounced rescue never scores a gate along its teleport path.
    if(step>Math.max(30,dt*120+2)){last.copy(p);return;}
    if(dist(p,start)>.45) started=true;
    if(started)elapsed+=dt;
    splitAge+=dt;
    for(const m of pointer)m.position.y=5.05+.20*Math.sin(elapsed*3.4);
    // Sweep the step, not just its endpoint: no lost gates at low frame rates.
    const f=step>1e-6?THREE.MathUtils.clamp(((c.x-last.x)*dx+(c.z-last.z)*dz)/(step*step),0,1):0;
    const closest=Math.hypot(c.x-last.x-dx*f,c.z-last.z-dz*f);
    last.copy(p);
    if(!started||closest>c.radius)return;
    index++; splitAge=0;
    if(index===end){mode='finished';best=Math.min(best??Infinity,elapsed);}
    setGate();
  }
  function snapshot(){
    const timed=mode==='running', finished=mode==='finished',target=timed?checkpoints[index]:null;
    return {mode,started,lap:mode==='free'?0:1,totalLaps:1,routeName,routeLength:map.routeLength??null,
      checkpoint:finished?end:timed?index+1:0,nextGateIndex:timed?index:null,clearedCount:index,
      totalCheckpoints:end,elapsed,best,splitAge,target:target?{...target}:null,
      distance:target?dist(pos(),target):null,
      prompt:timed?(!started?'Accelerate to start the clock':target.name):finished?'Lap complete':'Start time trial'};
  }
  function dispose(){if(disposed)return;disposed=true;marker.removeFromParent();for(const item of [box,line,inset,mist])item.dispose();}
  return {update,interact,restart,snapshot,dispose};
}

