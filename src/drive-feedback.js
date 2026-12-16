import * as T from 'three';

const MAX_SMOKE=44, MAX_MARKS=192, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Slip is actual work lost at the loaded contact patch. A skid does not
// emit from the exhaust, from an airborne wheel, or because a key was pressed.
export function skidLevel(w){
  if(!w?.grounded||!w.point||w.loadN<185)return 0;
  const angle=Math.abs(w.slipRad), ratio=Math.abs(w.slipRatio);
  if(angle<.105&&ratio<.24)return 0;
  return clamp((w.slipPowerW-2100)/19000,0,1);
}

function makeAudio(){
  let ctx,engine,motor,rumble,engineGain,skidGain,filter,master,noise,active=false,muted=false;
  const rate=(a,v,t=.075)=>a?.setTargetAtTime(v,ctx.currentTime,t);
  function unlock(){
    const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;
    if(!Audio)return;
    try{
      if(!ctx){
        ctx=new Audio();
        master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
        filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=520;
        engineGain=ctx.createGain();engineGain.gain.value=0;
        engineGain.connect(filter);filter.connect(master); 
        engine=ctx.createOscillator();engine.type='triangle';
        motor=ctx.createOscillator();motor.type='sawtooth';
        rumble=ctx.createOscillator();rumble.type='triangle';
        const harmonics=ctx.createGain();harmonics.gain.value=.26;
        const undertone=ctx.createGain();undertone.gain.value=.23;
        engine.connect(engineGain);motor.connect(harmonics).connect(engineGain);rumble.connect(undertone).connect(engineGain);
        engine.start();motor.start();rumble.start();
        // Locally generated, band-limited noise only. No downloaded audio.
        const b=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),d=b.getChannelData(0);
        let y=0;for(let i=0;i<d.length;i++){y=.64*y+.36*(Math.random()*2-1);d[i]=y;}
        const band=ctx.createBiquadFilter();band.type='bandpass';band.frequency.value=920;band.Q.value=1.25;
        noise=ctx.createBufferSource();noise.buffer=b;noise.loop=true;
        skidGain=ctx.createGain();skidGain.gain.value=0;
        noise.connect(band).connect(skidGain).connect(master);noise.start();
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    }catch{ /* The drive remains playable with no audio support. */ }
  }
  function setActive(v){active=Boolean(v);if(ctx&&master)rate(master.gain,active&&!muted?.52:0,.04);}
  function setMuted(v){muted=Boolean(v);setActive(active);return muted;}
  function update(vehicle,skid){
    if(!ctx||!active||muted||!engineGain)return;
    const rpm=vehicle.rpm??885,t=vehicle.throttle??0;
    const rev=rpm/60, pulse=rev*3.0;
    rate(engine.frequency,pulse);rate(motor.frequency,pulse*2.00);rate(rumble.frequency,rev*.995);
    rate(engineGain.gain,.048+.095*t+Math.min(.018,rpm*.000003));
    rate(filter.frequency,510+t*920+rpm*.066);
    rate(skidGain.gain,skid*.22,.053);
  }
  function dispose(){if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});}
  return {unlock,setActive,setMuted,muted:()=>muted,update,dispose};
}

export function createDriveFeedback({scene,software=false}){
  const audio=makeAudio();
  const smokeN=software?26:MAX_SMOKE;
  const smokeP=new Float32Array(3*smokeN),smokeA=new Float32Array(smokeN),smokeS=new Float32Array(smokeN);
  const smokeGeo=new T.BufferGeometry();
  const dynamic=(geo,name,arr,n)=>{
    const a=new T.BufferAttribute(arr,n).setUsage(T.DynamicDrawUsage);geo.setAttribute(name,a);return a;
  };
  const sp=dynamic(smokeGeo,'position',smokeP,3),sa=dynamic(smokeGeo,'aAlpha',smokeA,1),ss=dynamic(smokeGeo,'aSize',smokeS,1);
  const smokeMat=new T.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{pixelHeight:{value:480}},
    vertexShader:`attribute float aAlpha;attribute float aSize;varying float av;
      uniform float pixelHeight;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(aSize*pixelHeight/max(0.48,-p.z),1.,122.);av=aAlpha;}`,
    fragmentShader:`varying float av;
      void main(){
        vec2 p=(gl_PointCoord-.5)*2.; float r=length(p);
        float swirl=sin(dot(p,vec2(4.0,6.2)))*.06+cos(dot(p,vec2(9.3,-3.8)))*.039;
        float a=clamp(1.-r+swirl,0.,1.);if(av<.002||a<.001)discard;
        gl_FragColor=vec4(.76,.79,.82,a*a*av);
        #include <colorspace_fragment>
      }`});
  const smoke=new T.Points(smokeGeo,smokeMat);
  smoke.frustumCulled=false;smoke.name='Road-contact tyre smoke';smoke.renderOrder=5;smoke.visible=false;
  scene.add(smoke);
  const puffs=Array.from({length:smokeN},()=>({age:2,life:0,x:0,y:0,z:0,dx:0,dz:0,alpha:0,scale:0}));
  let nextPuff=0,nextMark=0,lastReset=null,markCount=0;
  const markP=new Float32Array(MAX_MARKS*18),skidGeo=new T.BufferGeometry();
  const mark=dynamic(skidGeo,'position',markP,3);skidGeo.setDrawRange(0,0);
  const skidMat=new T.MeshBasicMaterial({color:0x171921,transparent:true,opacity:.63,depthWrite:false,
    side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
  const marks=new T.Mesh(skidGeo,skidMat);
  marks.frustumCulled=false;marks.name='Bounded tyre marks';marks.renderOrder=2;scene.add(marks);
  const trails=new Map();
  function strip(a,b){
    const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);
    if(l<.025)return;
    const x=-dz*.086/l,z=dx*.086/l, ay=a.y+.022,by=b.y+.022;
    markP.set([a.x+x,ay,a.z+z, a.x-x,ay,a.z-z, b.x+x,by,b.z+z,
      a.x-x,ay,a.z-z,b.x-x,by,b.z-z,b.x+x,by,b.z+z],nextMark*18);
    nextMark=(nextMark+1)%MAX_MARKS;markCount=Math.min(MAX_MARKS,markCount+1);
    mark.needsUpdate=true;skidGeo.setDrawRange(0,markCount*6);
  }
  function lay(a,b,dt,vehicle){
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,l=Math.hypot(dx,dz);
    // Subdivide a full solver-frame trace on the slow graphics path. Cap by
    // real patch speed plus yaw, tracked resets and a hard space cutoff.
    const max=Math.min(5.2, .27+dt*(1.27*vehicle.speedKmh/3.6+Math.abs(vehicle.yawRate)*2.4));
    if(l<.055||l>max||Math.abs(dy)>.64)return;
    const segments=Math.ceil(l/.68);
    let from=a;
    for(let i=1;i<=segments;i++){
      const u=i/segments,to={x:a.x+u*dx,y:a.y+u*dy,z:a.z+u*dz};
      strip(from,to);from=to;
    }
  }
  function emit(p,s,yaw){
    const q=puffs[nextPuff];nextPuff=(nextPuff+1)%smokeN;
    Object.assign(q,{age:0,life:.64+Math.random()*.62+s*.40,x:p.x,y:p.y+.12,z:p.z,
      dx:.49-Math.sin(yaw)*.82+Math.random()*.36,dz:-.38-Math.cos(yaw)*.82+Math.random()*.39,
      alpha:.38+.27*s,scale:.54+Math.random()*.27});
  }
  function update(dt,vehicle,pixelHeight=480){
    if(!vehicle||!Number.isFinite(dt)||dt<=0)return;
    smokeMat.uniforms.pixelHeight.value=pixelHeight*.94;
    if(lastReset!==null&&lastReset!==vehicle.resets)trails.clear();
    lastReset=vehicle.resets;
    let loudness=0;
    for(const w of vehicle.wheels??[]){
      const level=skidLevel(w),slipping=level>.115;
      if(!slipping){trails.delete(w.id);continue;}
      loudness=Math.max(loudness,level);
      const t=trails.get(w.id)??{p:null,amount:0};
      t.amount+=dt*(4+14*level)*(software?.61:1);
      if(t.amount>=1){emit(w.point,level,vehicle.yaw);t.amount-=1;}
      if(t.p&&vehicle.speedKmh>6)lay(t.p,w.point,dt,vehicle);
      if(!t.p||Math.hypot(t.p.x-w.point.x,t.p.z-w.point.z)>=.045)t.p=w.point;
      trails.set(w.id,t);
    }
    audio.update(vehicle,loudness);
    let visible=false;
    for(const [i,p] of puffs.entries()){
      if(p.age>=p.life){smokeA[i]=0;continue;}
      p.age+=dt;
      const u=clamp(p.age/p.life,0,1);
      smokeA[i]=p.alpha*Math.min(1,.62+u*3)*(1-u)**1.55;
      smokeS[i]=p.scale*(1+1.65*u);
      smokeP.set([p.x+p.dx*p.age,p.y+.76*p.age,p.z+p.dz*p.age],i*3);
      visible ||= smokeA[i]>.002;
    }
    smoke.visible=visible;
    if(visible){sp.needsUpdate=true;sa.needsUpdate=true;ss.needsUpdate=true;}
  }
  function dispose(){
    audio.dispose();scene.remove(smoke,marks);
    for(const r of [smokeGeo,smokeMat,skidGeo,skidMat])r.dispose();
  }
  return {update,audio,dispose,snapshot:()=>({smoke:smokeA.filter(a=>a>.002).length,marks:markCount,muted:audio.muted()})};
}
