# Pelagos R / First Drive

One original sports coupe in today's build. Built for the local Biscayne Velocity Miami demo, not the independent Astra project.

## Files and rights
- `public/assets/cars/Pelagos_R_LOD0_v3.glb` is the verified and byte-identical visual candidate from the Pelagos asset review (exact SHA-256: `780466df35536832f3fe2bf5768940bf3bd31affa023c068f733a32964d99dc0`). Original archive, higher/lighter source LODs and earlier approvals are untouched.
- `public/assets/cars/PELAGOS-SOURCES-AND-LICENSES.md` records provenance. No external vehicle model, asset CDN or image download.
- LOD0 uses 136,228 triangles, 38 primitives and four embedded images; never count every shadow/postprocess pass as a single draw. Scene performance is not inferred from these counts.

## Module
- `createVehicle({scene,map,colliders,input})` owns its Rapier simulation plus the player's Three.js model. Run `update(dtSeconds)` per animation frame after input; collision uses a fixed 1/60s step, at most six steps per frame. Interpolated pose is exposed through stable `position`, `quaternion`, and `forward` objects.
- Input: mutable `{throttle,brake,steer,handbrake}` or function returning it. Throttle [-1,1], reverse on negative. Brake/handbrake [0,1]. Positive steer is driver-right (local −X, because the model points +Z).
- Physics: rear drive, front Ackermann steering with speed-dependent lock, suspension and service-brake impulse, slow-down-before-direction-change, rear handbrake, drag and modest anti-roll. Steering/pivot names, rolling radii and body dimensions match the frozen GLB. Controller and collision are not transferable to a different car without checking its rig and dimensions.
- `cameraAnchors.chase|hood|cockpit` each has stable world `position` and `target`; chase performs a wall ray check and stays horizon-level. App controls camera interpolation and camera switch.
- `reset()` returns to the real map's spawn yaw and road; automatic recovery for a sustained rollover, district exits and water away from tagged bridges. `snapshot()` is JSON-ready including reset reason/counter, speed, ground contact and gear. `dispose()` frees world and Three assets.
- Free driving and checkpoint race share the same input and physics. Tests do not ship an autopilot to the app.

## Repeatable QA
```sh
npm ci
node qa/vehicle.test.mjs
node qa/vehicle-route.test.mjs
```

The first test loads the exact local GLB into GLTFLoader, checks correct yaw through both left/right pivots, physical throttle/braking/reverse/handbrake, four grounded wheels, rotated spawn, wall collision, camera retraction, shoreline recovery/bridge allowance and equivalent fixed steps at 30/144 render Hz. The Node image shim checks PNG headers; actual decoding is done by browsers in the game and was independently verified on the frozen asset.

The route fixture builds the downloaded downtown map, actual city colliders, and the identical GLB; its scripted steering only lives under `qa/`. Initial run: 13/13 gates, 1,311.59 m in 102.57 simulated seconds (actual race clock), max centreline error 2.06 m, no resets. This is not user lap-time guidance, an in-browser gameplay capture or target hardware FPS certification.

## Known scope limits
One drivable vehicle (not a roster or traffic simulation). Simplified flat road physics, including tagged bridges; curb texture/height, car tuning, full suspension clearance, day/night glare, player collision hits and camera polish need real controller/device testing. Mirrors and dashboard artwork are static. The frozen player GLB is an art candidate: close inspection showed a glossy panel behind pedals and the strict 50 μm topology check flagged 653 overlapping body/wheel triangle pairs. No gross flicker in sampled asset renders, but further production geometry and cockpit refinements remain open. No modification was made to the GLB. See the art handoff for remaining asset notes.

