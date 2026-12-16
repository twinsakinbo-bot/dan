import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {createPelagosDriving} from './pelagos-driving.js';
import { buildRoadSurfaces } from './road-surfaces.js';

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const CAR_ROOT = 'Pelagos_R';
const CAR_FILE = 'assets/cars/Pelagos_R_LOD0_v3.glb';
const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 6;
const REST = .17;
const WHEEL_IDS = ['FL','FR','RL','RR'];
const WHEELBASE = 2.57;
const FRONT_TRACK = 1.644;
const VEHICLE_MASS_KG = 1150;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const signal = (v, low = 0) => Number.isFinite(v) ? clamp(v, low, 1) : 0;
const smooth = (value, target, rate) => value + (target - value) * (1 - Math.exp(-rate * FIXED_DT));
let wasm;
function initPhysics() { return wasm ??= RAPIER.init().catch(error => { wasm = null; throw error; }); }

function readIdentity(root) {
  if (!root) throw new Error('Pelagos_R root absent from the frozen game asset.');
  return WHEEL_IDS.map(id => {
    const susp = root.getObjectByName('Susp_' + id);
    const steer = root.getObjectByName('Steer_' + id);
    const wheel = root.getObjectByName('Wheel_' + id);
    const brake = root.getObjectByName('Brake_' + id);
    const front = id[0] === 'F';
    const radius = susp?.userData.wheelRadius_m;
    const x = (id[1] === 'L' ? 1 : -1) * (front ? .822 : .849);
    const origin = new THREE.Vector3(x, front ? .344 : .358, front ? 1.3 : -1.27);
    if (!susp || !steer || !wheel || !brake || susp.parent !== root || steer.parent !== susp ||
        wheel.parent !== steer || brake.parent !== steer || Math.abs(radius - origin.y) > 1e-5 ||
        !Number.isFinite(radius) || susp.position.distanceTo(origin) > 1e-5 ||
        wheel.position.lengthSq() > 1e-9 || steer.position.lengthSq() > 1e-9) {
      throw new Error('Incompatible rig at Pelagos ' + id + '. Expected exact frozen wheel hierarchy and pivot.');
    }
    return {id, susp, steer, wheel, brake, radius, front, origin:susp.position.clone()};
  });
}
function destroyModel(object) {
  const disposable = new Set();
  object.traverse(o => {
    if (!o.isMesh) return;
    disposable.add(o.geometry);
    for (const mat of [].concat(o.material)) {
      for (const x of Object.values(mat)) if (x?.isTexture) disposable.add(x);
      disposable.add(mat);
    }
  });
  object.removeFromParent();
  for (const x of disposable) x.dispose();
}
function addCityColliders(world, descriptors) {
  for (const c of descriptors) {
    const {x,z,hx,hz,yaw=0,pitch=0} = c;
    if (![x,z,hx,hz,yaw,pitch].every(Number.isFinite) || hx <= 0 || hz <= 0) continue;
    const hh = Number.isFinite(c.hy) ? clamp(c.hy,.15,24) : 2.25;
    const q = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, yaw);
    if(pitch)q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),pitch));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx,hh,hz)
      .setTranslation(x,Number.isFinite(c.y) ? c.y : hh-.025,z)
      .setRotation(q)
      .setFriction(.55)
      .setRestitution(.04));
  }
}

function measurement(body, target) {
  const p = body.translation(), q = body.rotation();
  target.p.set(p.x,p.y,p.z);
  target.q.set(q.x,q.y,q.z,q.w);
}

/**
 * Frozen Pelagos R model and a single raycast-car Rapier world.
 * input is a mutable {throttle, brake, steer, handbrake} object, or a function returning it.
 * throttle: -1..1 (negative requests reverse); steer: -1..1 (positive = driver right);
 * brake and handbrake: 0..1. dt in seconds, bounded accumulator at 60 Hz.
 * Optional loadModel(url) is for offline tests; default uses standard GLTFLoader.
 */
export async function createVehicle({scene,map,colliders=[],deckSurfaces=[],input={},loadModel} = {}) {
  if (!scene?.isObject3D) throw new TypeError('createVehicle requires a Three.js scene');
  const origin = map?.spawn ?? {};
  const spawn = {x:Number.isFinite(origin.x)?origin.x:0, z:Number.isFinite(origin.z)?origin.z:0,
    y:origin.y, roadId:origin.roadId, yaw:Number.isFinite(origin.yaw)?origin.yaw:0};
  const surfaces = buildRoadSurfaces(map,deckSurfaces);
  const surfaceOrigin = surfaces.spawnSurface(spawn);
  const spawnY = surfaceOrigin.y+.04;
  const spawnQ = new THREE.Quaternion().setFromAxisAngle(AXIS_Y,spawn.yaw);
  if(surfaceOrigin.kind==='deck') {
    const f=Math.sin(spawn.yaw)*.32,d=Math.cos(spawn.yaw)*.32;
    const a=surfaces.deckAt(spawn.x-f,spawn.z-d,{targetY:surfaceOrigin.y})?.y??surfaceOrigin.y;
    const b=surfaces.deckAt(spawn.x+f,spawn.z+d,{targetY:surfaceOrigin.y})?.y??surfaceOrigin.y;
    spawnQ.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.atan2(b-a,.64)));
  }
  const base = import.meta.env?.BASE_URL ?? '/';
  const url = base + CAR_FILE;
  await initPhysics();
  const gltf = await (loadModel ? loadModel(url) : new GLTFLoader().loadAsync(url));
  const model = gltf.scene;
  const root = model?.getObjectByName(CAR_ROOT);
  let wheels;
  try { wheels = readIdentity(root); }
  catch(error) { if (model) destroyModel(model); throw error; }
  const rearMaterials = new Set();
  model.traverse(o => {
    if (!o.isMesh) return;
    const materials = [].concat(o.material);
    if (materials.some(m => m?.transparent)) {
      // The imported model batches many different primitives beneath ChassisVisual.
      // A blended primitive should not cast an opaque windscreen or lens shadow.
      o.castShadow = false;
    } else o.castShadow = true;
    o.receiveShadow = true;
    for (const mat of materials) if (mat?.name.includes('Rear light red') && mat.emissive) rearMaterials.add(mat);
  });
  const rearLightBase = new Map([...rearMaterials].map(m => [m,m.emissiveIntensity]));
  const world = new RAPIER.World({x:0,y:-9.81,z:0});
  world.timestep = FIXED_DT;
  world.maxCcdSubsteps = 2;
  const colliderDesc = mesh => RAPIER.ColliderDesc.trimesh(mesh.vertices,mesh.indices,
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES|RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES|RAPIER.TriMeshFlags.DELETE_DUPLICATE_TRIANGLES)
    .setFriction(.88).setRestitution(.02);
  const ground = surfaces.land.indices.length?world.createCollider(colliderDesc(surfaces.land)):null;
  const deck = surfaces.deck.indices.length?world.createCollider(colliderDesc(surfaces.deck)):null;
  const groundHandle=ground?.handle,deckHandle=deck?.handle;
  addCityColliders(world,colliders);
  function mapLimit(x,y,z) {
    if (!surfaces.inBounds(x,z)) return 'district edge';
    if (!surfaces.wet(x,z)) return '';
    // The shoreline exemption requires a deck within the vertical wheel envelope,
    // never just a nearby OSM centreline or a deck above/below the active crossing.
    return surfaces.deckAt(x,z,{minY:y-.78,maxY:y+.325,targetY:y}) ? '' : 'shoreline';
  }
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(spawn.x,spawnY,spawn.z)
    .setRotation(spawnQ)
    .setCcdEnabled(true)
    .setCanSleep(false)
    .setAngularDamping(.84)
    .setLinearDamping(.035));
  world.createCollider(RAPIER.ColliderDesc.cuboid(.67,.14,1.76)
    .setTranslation(0,.404,0).setMass(VEHICLE_MASS_KG).setFriction(.46).setRestitution(.12),body);
  // No generic ground plane over water, and no tyre suspension on rails or walls.
  const driveable = c => c.handle===groundHandle||c.handle===deckHandle;
  function newController() {
    const c = world.createVehicleController(body);
    c.indexUpAxis = 1;
    // Rapier 0.21 uses this setter name, not the read-only indexForwardAxis.
    c.setIndexForwardAxis = 2;
    wheels.forEach((w,i) => {
      c.addWheel({x:w.origin.x,y:w.origin.y+REST,z:w.origin.z},{x:0,y:-1,z:0},{x:-1,y:0,z:0},REST,w.radius);
      c.setWheelSuspensionStiffness(i,w.front ? 26.7 : 28.7);
      c.setWheelSuspensionCompression(i,4.6);
      c.setWheelSuspensionRelaxation(i,4.8);
      c.setWheelMaxSuspensionTravel(i,.108);
      c.setWheelMaxSuspensionForce(i,10500);
      // The controller is suspension-only. Custom tyres consume its real loads.
      c.setWheelFrictionSlip(i,0);
      c.setWheelSideFrictionStiffness(i,0);
      c.setWheelEngineForce(i,0);
      c.setWheelBrake(i,0);
    });
    return c;
  }
  let vc = newController();
  const driving=createPelagosDriving(wheels,FIXED_DT);
  const previous = {p:new THREE.Vector3(),q:new THREE.Quaternion()};
  const next = {p:new THREE.Vector3(),q:new THREE.Quaternion()};
  const position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  const forward = new THREE.Vector3(0,0,1), heading = new THREE.Quaternion();
  const v = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(), corrective = new THREE.Vector3();
  const cameraOrigin = new THREE.Vector3(), cameraOffset = new THREE.Vector3();
  const cameraCollision = colliders.length||deck ? c=>c.handle!==groundHandle : null;
  const makeAnchor = () => ({position:new THREE.Vector3(),target:new THREE.Vector3()});
  const chase = makeAnchor(), hood = makeAnchor(), cockpit = makeAnchor();
  const cameraAnchors = {chase,hood,cockpit,interior:cockpit,incar:cockpit};
  let leftOver = 0, pedals = 0, steering = 0, service = 0, braking = 0,
      sign = 1, signedSpeed = 0, speedMps = 0, yaw = spawn.yaw, contacts = 0, deckContacts = 0,
      disposed = false, stalled = 0, resets = 0, limitClock = 0, resetReason = '';
  const controls = {throttle:0,brake:0,steer:0,handbrake:0};

  function refreshPose(alpha) {
    position.copy(previous.p).lerp(next.p,alpha);
    quaternion.copy(previous.q).slerp(next.q,alpha);
    root.position.copy(position); root.quaternion.copy(quaternion);
    forward.set(0,0,1).applyQuaternion(quaternion);
    yaw = Math.atan2(forward.x,forward.z);
    heading.setFromAxisAngle(AXIS_Y,yaw);
    // Chase ignores pitch/roll for a readable horizon. The driver views follow the chassis.
    chase.position.set(0,2.45,-5.95).applyQuaternion(heading).add(position);
    chase.target.set(0,.82,1.84).applyQuaternion(heading).add(position);
    if (cameraCollision) {
      cameraOrigin.set(0,1.17,-.52).applyQuaternion(heading).add(position);
      cameraOffset.subVectors(chase.position,cameraOrigin);
      const distance=cameraOffset.length();
      cameraOffset.multiplyScalar(1/distance);
      const hit = world.castRay(new RAPIER.Ray(cameraOrigin,cameraOffset),distance,true,
        undefined,undefined,undefined,body,cameraCollision);
      if (hit && hit.timeOfImpact>0) chase.position.copy(cameraOrigin)
        .addScaledVector(cameraOffset,Math.max(.16,hit.timeOfImpact-.24));
    }
    hood.position.set(.03,1.035,.88).applyQuaternion(quaternion).add(position);
    hood.target.set(.03,.96,10).applyQuaternion(quaternion).add(position);
    cockpit.position.set(.36,1.029,-.18).applyQuaternion(quaternion).add(position);
    cockpit.target.set(.28,.975,8.5).applyQuaternion(quaternion).add(position);
    for (const [i,w] of wheels.entries()) {
      const length = vc.wheelSuspensionLength(i) ?? REST;
      w.susp.position.y = w.origin.y + clamp(REST-length,-.105,.105);
      w.steer.rotation.y = w.front ? (vc.wheelSteering(i) ?? 0) : 0;
      w.wheel.rotation.x = driving.rotation(i);
    }
    for (const m of rearMaterials) m.emissiveIntensity = rearLightBase.get(m) * (.76 + 1.95*braking);
  }

  function updateContacts() {
    contacts=0;deckContacts=0;
    for(let i=0;i<wheels.length;i++)if(vc.wheelIsInContact(i)){
      contacts++;
      if(deck&&vc.wheelGroundObject(i)?.handle===deckHandle)deckContacts++;
    }
  }
  function solveStep() {
    previous.p.copy(next.p); previous.q.copy(next.q);
    const velocity = body.linvel();
    v.set(velocity.x,velocity.y,velocity.z);
    dir.set(0,0,1).applyQuaternion(next.q);
    const pitchSpeed = v.dot(dir);
    const lateralSpeed = Math.hypot(velocity.x,velocity.z);
    const request = Math.sign(controls.throttle);
    const flipAtSpeed = request !== 0 && pitchSpeed * request < -.70;
    if (request !== 0 && !flipAtSpeed) sign = request;
    const pedal = flipAtSpeed || controls.brake>.03 ? 0 : Math.abs(controls.throttle);
    pedals = smooth(pedals,pedal,pedal > pedals ? 6 : 15);
    service = smooth(service,Math.max(controls.brake,flipAtSpeed ? Math.abs(controls.throttle)*.88 : 0),13);
    braking = Math.max(service,.62*controls.handbrake);
    // Driver retains countersteer authority when the chassis is already slipping.
    const steerRoom = clamp((Math.abs(driving.sideslip())-.10)/.32,0,1)*.37;
    const maxSteer = Math.min(.69,.105 + .49 / (1 + (lateralSpeed / 11.9)**1.53) + steerRoom);
    // The mesh right side is local -X. Ackermann differential tightens the inside tyre.
    steering = smooth(steering,-controls.steer * maxSteer, controls.steer ? 8.7 : 12);
    const turn = Math.abs(steering);
    let left = 0,right = 0;
    if (turn>.001) {
      const rad = WHEELBASE/Math.tan(turn);
      const inner = Math.atan(WHEELBASE/(rad-FRONT_TRACK*.5));
      const outer = Math.atan(WHEELBASE/(rad+FRONT_TRACK*.5));
      left = steering>0 ? inner : -outer;
      right = steering>0 ? outer : -inner;
    }
    vc.setWheelSteering(0,left);
    vc.setWheelSteering(1,right);
    const parked=controls.throttle===0&&lateralSpeed<.28;
    const drive=!flipAtSpeed&&controls.brake<.03&&service<.11;
    // Modest drag and upright compliance are physical forces, not teleport assists.
    // Half-axle spring stabilisation only while the tyres have road contact.
    body.resetForces(false); body.resetTorques(false);
    body.addForce({x:-.37*lateralSpeed*velocity.x,y:0,z:-.37*lateralSpeed*velocity.z},false);
    if (contacts>=2) {
      up.set(0,1,0).applyQuaternion(next.q);
      corrective.crossVectors(up,AXIS_Y).multiplyScalar(2850);
      body.addTorque(corrective,false);
    }
    vc.updateVehicle(FIXED_DT,undefined,undefined,driveable);
    driving.step(vc,body,{pedals,sign,service,braking,drive,parked,handbrake:controls.handbrake,
      velocity:body.linvel(),rotation:next.q});
    world.step();
    updateContacts();
    measurement(body,next);
    const vel = body.linvel();
    dir.set(0,0,1).applyQuaternion(next.q);
    signedSpeed = dir.x*vel.x + dir.y*vel.y + dir.z*vel.z;
    speedMps = Math.hypot(vel.x,vel.z);
    up.set(0,1,0).applyQuaternion(next.q);
    stalled = up.y<.28 && speedMps<3 ? stalled+FIXED_DT : 0;
    const limit = mapLimit(next.p.x,next.p.y,next.p.z);
    limitClock = limit ? limitClock+FIXED_DT : 0;
    if (next.p.y < -3 || stalled>1.85 || limitClock>.27) {
      reset(limit || 'vehicle recovery');
      return true;
    }
    return false;
  }

  function reset(reason='manual') {
    if (disposed) return;
    resets++; resetReason=reason; limitClock=0;
    leftOver=0;pedals=0;steering=0;service=0;braking=0;sign=1;
    signedSpeed=0;speedMps=0;contacts=0;deckContacts=0;stalled=0;
    body.resetForces(true);body.resetTorques(true);
    body.setTranslation({x:spawn.x,y:spawnY,z:spawn.z},true);
    body.setRotation(spawnQ,true);
    body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
    world.propagateModifiedBodyPositionsToColliders();
    world.removeVehicleController(vc);
    vc = newController();
    driving.reset();
    // Set the body onto its springs before the player can steer or power away.
    for(let i=0;i<wheels.length;i++)vc.setWheelBrake(i,45);
    for (let i=0;i<27;i++) {
      vc.updateVehicle(FIXED_DT,undefined,undefined,driveable);
      world.step();
    }
    updateContacts();
    measurement(body,next);
    previous.p.copy(next.p); previous.q.copy(next.q);
    driving.settle(vc);
    refreshPose(1);
  }
  function update(dt) {
    if (disposed || !Number.isFinite(dt) || dt <= 0) return;
    const state = (typeof input === 'function' ? input() : input) ?? {};
    controls.throttle = signal(state.throttle,-1);
    controls.brake = signal(state.brake);
    controls.steer = signal(state.steer,-1);
    controls.handbrake = signal(state.handbrake);
    leftOver = Math.min(MAX_SUBSTEPS*FIXED_DT,leftOver+dt);
    while (leftOver+1e-9 >= FIXED_DT) {
      leftOver = Math.max(0,leftOver-FIXED_DT);
      if (solveStep()) return;
    }
    refreshPose(clamp(leftOver/FIXED_DT,0,1));
  }
  function snapshot() {
    const speedKmh = speedMps*3.6, signedSpeedKmh = signedSpeed*3.6;
    const gear = Math.abs(signedSpeedKmh)<.45 && Math.abs(controls.throttle)<.03 ? 'N' :
      (Math.abs(signedSpeedKmh)<.45 ? sign<0 : signedSpeedKmh<0) ? 'R' : 'D';
    return {
      asset:'Pelagos R', assetVersion:'3.0.0-rc1', ready:!disposed,
      x:position.x, y:position.y, z:position.z, yaw, position:{x:position.x,y:position.y,z:position.z},
      speedKmh,signedSpeedKmh,speedMps, speed:speedKmh,gear,
      contacts, wheelContacts:contacts, deckContacts, surface:!contacts?'air':deckContacts>=2?'deck':'land',
      grounded:contacts>=2, mph:speedKmh*.621371,
      inputs:{...controls}, steeringRad:steering, braking, resets, resetReason,
      ...driving.snapshot(sign),
    };
  }
  function dispose() {
    if (disposed) return;
    disposed=true;
    world.removeVehicleController(vc);
    world.free();
    destroyModel(model);
  }
  reset();
  resets=0;resetReason='';
  scene.add(model);
  const surfaceInfo = Object.freeze({landTriangles:surfaces.land.indices.length/3,deckTriangles:surfaces.deckCount,
    spawnSurface:surfaceOrigin.kind,spawnHeightM:surfaceOrigin.y});
  return {position,quaternion,forward,cameraAnchors,root,surfaceInfo,update,reset,snapshot,dispose};
}


