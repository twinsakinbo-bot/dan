import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {loadMap} from './map.js';
import {buildCity} from './city.js';
import {createVehicle} from './vehicle.js';
import {createInteractions} from './interactions.js';
import {createRace} from './race.js';

const $=id=>document.getElementById(id);
const world=$('world'), pause=$('pause'), notice=$('feedback'), prompt=$('use'), message=$('message');
const input={throttle:0,steer:0,handbrake:0,brake:0},held=new Set(),touch=new Map();
const views=['chase','hood','cockpit'], reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
const clock={elapsedTime:0,getElapsedTime(){return this.elapsedTime;}};
const compact=()=>innerWidth<740||matchMedia('(pointer:coarse)').matches;
const fmt=n=>[Math.floor(n/60),Math.floor(n%60),Math.floor(100*n)%100].map(v=>String(v).padStart(2,'0')).join(':').replace(/:(\d\d)$/,'.$1');
const state=()=>document.body.dataset.state;
let softwareGL=false;
let scene,camera,renderer,sun,city,car,race,map,people,env,blob,sky,cityMap,view=0,ready=false,
    lastFrame=0,toastFor=0,dialogFor=0,lastMap=-10,fitScale=1,perf=0,totalFrames=0,quality=1,
    bootError=null,switched=true,preloaded=false;
const aim=new THREE.Vector3(), temp=new THREE.Vector3();
function snapshot(){
  const v=car?.snapshot()||null, r=race?.snapshot()||null, i=people?.snapshot?.()??null;
  return {version:'0.1.1-downtown',ready,state:state(),paused:state()==='paused',error:bootError,
    position:v?.position??null,speedKmh:v?.speedKmh??0,mode:r?.mode??'free',race:r,
    camera:views[view],gear:v?.gear??'N',contacts:v?.contacts??0,vehicle:v,interaction:i,interactions:i,
    prompt:prompt.hidden?'':prompt.textContent,dialog:message.hidden?null:{title:$('dialog-title').textContent,text:$('dialog-text').textContent},
    city:city?.counts,frame:totalFrames};
}
Object.defineProperty(window,'__BV',{value:Object.freeze({snapshot:()=>structuredClone(snapshot())})});
function ui(s){document.body.dataset.state=s;$('hud').hidden=s!=='driving';}
function error(e){
  console.error(e);ready=false;bootError=e?.message||String(e);
  ui('error');$('load').textContent=bootError;$('retry').hidden=false;
}
$('retry').onclick=()=>location.reload();
function setupStage(){
  const gl=world.getContext('webgl2',{antialias:true,powerPreference:'high-performance',alpha:false});
  if(!gl)throw new Error('WebGL 2 is unavailable. Enable hardware acceleration or try a current browser.');
  const rendererInfo=gl.getExtension('WEBGL_debug_renderer_info');
  softwareGL=!!rendererInfo && /swiftshader|llvmpipe|software|swift raster/i.test(gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL));
  if(softwareGL)quality=.76;
  renderer=new THREE.WebGLRenderer({canvas:world,context:gl,antialias:true});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
  renderer.shadowMap.enabled=!compact()&&!softwareGL;renderer.transmissionResolutionScale=compact()?.45:.66;renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.setClearColor(0xa4dcef);
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.052,900);
  scene.fog=new THREE.Fog(0xc7e2ea,compact()?88:145,compact()?308:475);
  const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();
  env=pmrem.fromScene(room,.04);scene.environment=env.texture;scene.environmentIntensity=.58;
  room.dispose();pmrem.dispose();
  sky=new THREE.Mesh(new THREE.SphereGeometry(660,40,22),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 v;
      void main(){
        vec3 n=normalize(v); float y=pow(clamp(n.y*1.53,0.,1.),.62);
        vec3 blue=mix(vec3(.67,.84,.89),vec3(.10,.43,.81),y);
        float d=max(0.,dot(n,normalize(vec3(-.46,.8,-.68))));
        blue+=vec3(1.,.91,.76)*(.45*pow(d,14.)+1.9*pow(d,480.));
        gl_FragColor=vec4(blue,1.);
        #include <colorspace_fragment>
      }`}));
  sky.name='Bay sky';sky.renderOrder=-5;scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xe6f6ff,0xffd7b0,1.78));
  sun=new THREE.DirectionalLight(0xfff1dc,2.55);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-45,right:45,top:45,bottom:-45,near:1,far:245});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;
  scene.add(sun,sun.target);
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#000e');g.addColorStop(.60,'#000a');g.addColorStop(1,'#0000');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  blob=new THREE.Mesh(new THREE.PlaneGeometry(3.1,6.45),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,opacity:.67,depthWrite:false}));
  blob.name='Underbody occlusion';blob.rotation.order='YXZ';blob.rotation.x=-Math.PI/2;scene.add(blob);
  resize();
}
function resize(){
  if(!renderer)return;
  camera.aspect=innerWidth/Math.max(innerHeight,1);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,compact()?1.35:1.55,Math.sqrt(2160000/(innerWidth*innerHeight)))*quality);
  renderer.setSize(innerWidth,innerHeight,false);
  camera.updateProjectionMatrix();switched=true;
}
function updateCamera(dt,info,menu){
  if(menu){
    const portrait=innerWidth<600&&innerHeight>innerWidth;
    const drift=reduced||softwareGL?0:.085*Math.sin(clock.elapsedTime*.17);
    // A front three-quarter view of the actual player vehicle, not a splash asset.
    const l=portrait?Math.max(7.9,4.65/camera.aspect):7.90;
    temp.set(-Math.sin(.84+drift)*l,portrait?1.85:1.5,Math.cos(.84+drift)*l).applyQuaternion(car.quaternion).add(car.position);
    camera.position.copy(temp);aim.copy(car.position);aim.y+=portrait?.12:.78;
    camera.fov=portrait?61:Math.max(32,Math.min(52,57/camera.aspect));
    camera.setViewOffset(innerWidth,innerHeight,portrait?innerWidth*.012:-innerWidth*.191,portrait?innerHeight*.096:0,innerWidth,innerHeight);
    switched=true;
  }else{
    const a=car.cameraAnchors[views[view]], chase=view===0;
    if(camera.view?.enabled)camera.clearViewOffset();
    const f=chase?Math.min(77,(camera.aspect<.85?74:59)+info.speedKmh*.044):view===1?67:78;
    camera.fov=switched?f:THREE.MathUtils.lerp(camera.fov,f,1-Math.exp(-dt*4));
    if(switched||!chase||camera.position.distanceToSquared(a.position)>152){
      camera.position.copy(a.position);aim.copy(a.target);
    }else{
      camera.position.lerp(a.position,1-Math.exp(-dt*14));
      aim.lerp(a.target,1-Math.exp(-dt*22));
    }
    switched=false;
  }
  camera.lookAt(aim);camera.updateProjectionMatrix();sky.position.copy(camera.position);
  blob.position.set(info.x,.066,info.z);blob.rotation.y=info.yaw;
  const x=Math.floor(info.x/3)*3,z=Math.floor(info.z/3)*3;
  sun.target.position.set(x,0,z);sun.position.set(x-45,89,z-69);
  city.update?.(camera,softwareGL?242:compact()?301:471);
}
function rasterDistrict(){
  // Once per load. No tile API, external image, route API or position tracking.
  const {minX,minZ,maxX,maxZ}=map.bounds;
  const c=document.createElement('canvas');c.width=Math.ceil(maxX-minX);c.height=Math.ceil(maxZ-minZ);
  const g=c.getContext('2d');g.fillStyle='#132b36';g.fillRect(0,0,c.width,c.height);
  g.translate(-minX,-minZ);g.lineCap='round';g.lineJoin='round';
  const line=points=>{g.beginPath();points.forEach(([x,z],i)=>i?g.lineTo(x,z):g.moveTo(x,z));};
  for(const [xs,color] of [[map.water,'#206571'],[map.buildings,'#253e48']]){
    g.fillStyle=color;for(const obj of xs){line(obj.points);g.fill();}
  }
  g.strokeStyle='#627d86';
  for(const road of map.roads){line(road.points);g.lineWidth=THREE.MathUtils.clamp(road.width*.74,2,10);g.stroke();}
  return c;
}
function updateRadar(info,r){
  const g=$('map').getContext('2d'),{minX,minZ}=map.bounds;
  const {x,z,yaw}=info, angle=yaw+Math.PI;
  g.fillStyle='#102531';g.fillRect(0,0,420,420);
  g.save();g.translate(210,230);g.rotate(angle);g.scale(1.28,1.28);g.translate(-x,-z);
  g.drawImage(cityMap,minX,minZ);
  if(r.target){
    g.beginPath();map.route?.forEach(([X,Z],i)=>i?g.lineTo(X,Z):g.moveTo(X,Z));
    g.lineWidth=4;g.strokeStyle='#dfff41';g.stroke();
    g.fillStyle='white';g.beginPath();g.arc(r.target.x,r.target.z,10,0,Math.PI*2);g.fill();
  }else{
    const now=people.snapshot?.();
    for(const m of [...(now?.landmarks??[]),...(now?.npcs??[])]){
      g.beginPath();g.arc(m.x,m.z,6,0,Math.PI*2);g.fillStyle=m.kind==='npc'?'#87ffe9':'#fdab83';g.fill();
    }
  }
  g.restore();
  g.font='bold 26px Arial';g.fillStyle='white';g.textAlign='center';
  g.fillText('N',210+180*Math.sin(angle),218-180*Math.cos(angle));
  g.beginPath();g.moveTo(210,203);g.lineTo(231,254);g.lineTo(210,244);g.lineTo(189,254);g.closePath();
  g.strokeStyle='#091e23';g.lineWidth=6;g.stroke();g.fillStyle='#dbff3d';g.fill();
  let closest=45*45, name='Downtown Miami';
  for(const road of map.roads)if(road.name)for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0], dz=b[1]-a[1];
    const t=THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
    const d=(x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2;
    if(d<closest){closest=d;name=road.name;}
  }
  $('street').textContent=name;
}
function toast(text,seconds=1.35){
  notice.textContent=text;notice.hidden=false;toastFor=seconds;
}
function dismiss(){message.hidden=true;dialogFor=0;}
function updateHud(dt,v,r){
  $('speed').value=Math.round(v.speedKmh);$('gear').textContent=v.gear;
  $('power').style.width=Math.min(100,v.speedKmh*.6)+'%';
  const timed=r.mode==='running';
  $('mode').textContent=timed?'Time trial':'Free drive';$('tLabel').textContent=timed?'Free drive':'Time trial';
  $('trialInfo').hidden=$('guide').hidden=!timed;
  if(timed){
    $('timer').textContent=fmt(r.elapsed);
    $('counter').textContent='Gate '+r.checkpoint+' / '+r.totalCheckpoints;
    $('segments').style.setProperty('--done',(r.clearedCount/r.totalCheckpoints*100)+'%');
    $('next').textContent=r.started?r.target.name:r.prompt;
    $('meters').textContent=Math.round(r.distance)+' m';
    $('arrow').style.transform='rotate('+(v.yaw-Math.atan2(r.target.x-v.x,r.target.z-v.z))+'rad)';
  }
  if((toastFor-=dt)<=0)notice.hidden=true;
  if((dialogFor-=dt)<=0||v.speedKmh>16)dismiss();
  const label=!timed&&v.speedKmh<12&&message.hidden?people.prompt():'';
  prompt.hidden=!label;if(label)prompt.textContent=label;
  if(clock.elapsedTime-lastMap>.095){updateRadar(v,r);lastMap=clock.elapsedTime;}
}
function clearInput(){
  held.clear();touch.clear();for(const btn of document.querySelectorAll('[data-drive]'))btn.classList.remove('pressed');
  input.throttle=input.steer=input.brake=input.handbrake=0;
}
function sample(){
  const pad=new Set(touch.values());
  const down=(a,b,t)=>held.has(a)||held.has(b)||pad.has(t);
  input.steer=+down('KeyD','ArrowRight','right')-down('KeyA','ArrowLeft','left');
  input.throttle=+down('KeyW','ArrowUp','go')-down('KeyS','ArrowDown','back');
  input.handbrake=+(held.has('Space')||pad.has('hand'));
}
function start(timed){
  if(!ready)return;
  if(pause.open)pause.close();
  clearInput();dismiss();car.reset();switched=true;lastMap=-10;notice.hidden=true;
  if(race.snapshot().mode!=='free')race.interact();
  if(timed)race.interact();
  ui('driving');switched=true;world.focus({preventScroll:true});lastFrame=performance.now();
}
function showPause(finished=false){
  if(!ready||state()!=='driving')return;
  const r=race.snapshot();clearInput();dismiss();ui('paused');
  $('pauseName').textContent=finished?'Lap complete':'Paused';
  $('resume').textContent=finished?'Race again':'Resume';
  $('result').hidden=!finished;
  if(finished)$('result').textContent=fmt(r.elapsed)+'  ·  Best '+fmt(r.best);
  $('switch').textContent=r.mode==='free'?'Start time trial':'Free drive';
  pause.showModal();
}
function resume(){
  if(state()!=='paused')return;
  if(race.snapshot().mode==='finished'){start(true);return;}
  pause.close();ui('driving');lastFrame=performance.now();world.focus({preventScroll:true});
}
function action(name){
  if(!ready)return;
  if(name==='pause'){state()==='paused'?resume():showPause();return;}
  if(state()!=='driving')return;
  if(name==='trial'){
    if(race.snapshot().mode==='free')start(true);
    else{race.interact();notice.hidden=true;toast('Free drive');}
  }else if(name==='camera'){
    view=(view+1)%views.length;switched=true;toast(['Chase camera','Hood camera','Cockpit camera'][view]);
  }else if(name==='reset'){
    clearInput();car.reset();race.restart();switched=true;dismiss();toast(race.snapshot().mode==='free'?'Car reset':'Trial restarted');
  }else if(name==='interact'){
    if(!message.hidden){dismiss();return;}
    if(car.snapshot().speedKmh>=12||race.snapshot().mode!=='free')return;
    const info=people.interact();
    if(!info){toast('Stop near a person or a marker.');return;}
    $('dialog-kind').textContent=info.kind==='npc'?'Local':'Downtown';$('dialog-title').textContent=info.title;
    $('dialog-text').textContent=info.text;message.hidden=false;dialogFor=10;prompt.hidden=true;
  }
}
$('start').onclick=()=>start(false);$('trial').onclick=()=>start(true);
$('resume').onclick=resume;$('switch').onclick=()=>start(race.snapshot().mode==='free');
$('menu').onclick=()=>{pause.close();car.reset();if(race.snapshot().mode!=='free')race.interact();view=0;ui('menu');switched=true;};
$('dismiss').onclick=dismiss;
pause.addEventListener('cancel',e=>{e.preventDefault();resume();});
world.tabIndex=-1;
for(const b of document.querySelectorAll('[data-action]'))b.onclick=()=>{action(b.dataset.action);if(state()==='driving')world.focus({preventScroll:true});};
for(const b of document.querySelectorAll('[data-drive]')){
  b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);touch.set(e.pointerId,b.dataset.drive);b.classList.add('pressed');};
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{touch.delete(e.pointerId);if(![...touch.values()].includes(b.dataset.drive))b.classList.remove('pressed');};
}
const commands={KeyT:'trial',KeyC:'camera',KeyR:'reset',KeyE:'interact',Escape:'pause'};
addEventListener('keydown',e=>{
  if(!ready||e.altKey||e.metaKey||e.ctrlKey||state()==='paused')return;
  if(e.code==='Space'&&e.target instanceof HTMLButtonElement)return;
  const drive=/^(Key[WASD]|Arrow(Up|Left|Down|Right)|Space)$/.test(e.code);
  if(state()==='menu'&&(drive||e.code==='KeyT')){start(e.code==='KeyT');if(e.code==='KeyT')return;}
  if(state()!=='driving')return;
  if(drive){e.preventDefault();held.add(e.code);}
  else if(!e.repeat&&commands[e.code]){e.preventDefault();action(commands[e.code]);}
});
addEventListener('keyup',e=>held.delete(e.code));
addEventListener('resize',resize);
addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)showPause();});
world.addEventListener('webglcontextlost',e=>{e.preventDefault();error(new Error('Graphics paused. Reload to restart the drive.'));});
function draw(ts){
  if(!ready)return;
  // The main menu can be static on battery-friendly or software devices.
  if((softwareGL||reduced)&&state()==='menu'&&!switched&&ts-lastFrame<350){requestAnimationFrame(draw);return;}
  const dt=Math.max(0,Math.min(.1,(ts-lastFrame)/1000||0));lastFrame=ts;
  if(state()!=='paused'&&!document.hidden){
    const menu=state()==='menu';clock.elapsedTime+=dt;
    if(!menu){
      sample();const before=car.snapshot().resets;car.update(dt);
      if(car.snapshot().resets!==before){race.restart();switched=true;toast('Car reset');}
      race.update(dt);
    }
    const info=car.snapshot(),r=race.snapshot();
    people.update(dt,{canInteract:!menu&&r.mode==='free'&&info.speedKmh<12});
    updateCamera(dt,info,menu);
    if(!menu)updateHud(dt,info,r);else switched=false;
    renderer.render(scene,camera);totalFrames++;
    if(!menu&&r.mode==='finished')showPause(true);
    if(dt>.045)perf++;else perf=Math.max(0,perf-1);
    if(!softwareGL&&perf>15&&quality>.66){
      quality-=.18;renderer.shadowMap.enabled=false;resize();perf=0;
    }
  }
  requestAnimationFrame(draw);
}
async function boot(){
  setupStage();map=await loadMap();$('load').textContent='Building Miami streets…';await frame();await frame();
  city=buildCity({scene,map});cityMap=rasterDistrict();
  $('load').textContent='Preparing the Pelagos R…';await frame();
  car=await createVehicle({scene,map,colliders:city.colliders,input});
  // Software WebGL cannot afford full scene refraction on every frame.
  // Keep the same model, textures and rig. Approximate tint at reduced quality.
  if(softwareGL)car.root.traverse(o=>{
    if(!o.isMesh)return;
    for(const m of [].concat(o.material))if(m.transmission>.01){
      m.transmission=0;m.transparent=true;m.opacity=.29;m.depthWrite=false;m.needsUpdate=true;
    }
  });
  race=createRace({scene,map,playerPosition:car.position});
  people=createInteractions({scene,map,playerPosition:car.position,clock});
  $('tour').textContent=map.routeName+' · '+(map.routeLength/1000).toFixed(2)+' km · '+map.checkpoints.length+' gates';
  $('load').textContent='Setting the lights…';await frame();
  updateCamera(0,car.snapshot(),true);renderer.render(scene,camera);
  ready=true;ui('menu');lastFrame=performance.now();requestAnimationFrame(draw);
}
boot().catch(error);
