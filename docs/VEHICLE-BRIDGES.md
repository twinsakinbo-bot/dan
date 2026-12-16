# Biscayne Velocity v0.2 • bridge vehicle collision

Map-coverage branch only. The published First Drive and its Pelagos GLB remain unchanged.

- Flat land collision occupies only dry portions of the playable bounds. Mesh strips are bounded by exact water rings, holes, ring intersections and the exact nonrectangular coverage outline; wet polygons do not have an invisible floor. The trimmable renderer's non-drivable open water is allowed to be visual only.
- Billable map services, terrain or normal assets are not needed. Approved bridge visuals provide exact metre-space quads from the renderer. Physics uses the same corner positions and two triangles per quad. A road's bridge tag, high layer or proximity never creates physical support.
- Each wheel ray can hit the land or a true elevated deck. Side rails collide with the vehicle but never act as driveable surfaces. The same orientation convention supports rails angled to a graded roadway. The chase camera's obstacle check includes bridge geometry.
- A named/versioned spawn may specify `spawn.y` and/or `spawn.roadId`. A body spawned over water needs a matching rendered deck. For sloped resets the initial yaw remains unchanged and starting pitch follows sampled deck grade. Normal Bayfront start is still at street level.
- The wet-area recovery rule accepts only a deck close to the car's current altitude. Unsupported water, road geometry gaps and district exits recover to the authorised spawn; the active race resets its progress as before. There is no jumping between disconnected crossings.
- `snapshot()` adds `surface` (`land`, `deck`, `air`) and the number of wheels whose ray hits a deck, `deckContacts`. Exposed `surfaceInfo` reports topology counts and nominated spawn surface.

## Reproducible tests

```sh
npm ci
node tests/vehicle-bridges.test.mjs
node tests/vehicle-bayfront-regression.test.mjs
node tests/vehicle-coverage.test.mjs
node tests/vehicle-brickell.test.mjs
node tests/vehicle-brickell-connectors.test.mjs
```

The first uses synthetic road/river geometry but the actual city renderer to generate deck and rail data, frozen Pelagos model, and Rapier raycast vehicle. It tests overlap/hole water geometry, off-bridge shore recovery, passing over water on supported ramp/deck surfaces, elevated rail stop and reset. At mixed shore seams a car can momentarily have one axle on land and one on the deck; the acceptance window also checks the stable midspan separately. No teleportation or special vehicle dynamics in the test.

The second uses the exact in-game city and race modules to drive the original Bayfront Circuit. The third runs both joined mapped Brickell Avenue carriageways if there is an explicitly profiled deck asset. If the active map has no accepted deck, it prints `not-exercised`, which is not a bridge drive pass. Tests use constrained scripted controls at steady town speeds rather than production FPS or input quality claims. Source confidence, elevation accuracy, weather, bascule motion and visually convincing complete city coverage are separate from physics verification.


**RC2 coverage finding:** The OSM expansion occupies an L, not a filled bounding rectangle. Land triangles and accepted spawn/recovery now stop at those exact polygons, preventing invisible pavement in the omitted southwest. The independent coverage witness tests points in the visual void, real dry land, and the boundary; no content was added outside the captured map. The full connector fixture replays both approx. 2.22 km outbound and 1.88 km return, not just the bridge.
