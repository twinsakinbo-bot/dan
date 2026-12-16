# Downtown city scenery

This module dresses the bundled OpenStreetMap-derived Downtown Miami slice: **880 road features, 422 building footprints, and three water polygons**. See [MIAMI-MAP.md](MIAMI-MAP.md) for extent, attribution, geography, measured vs estimated heights, and the ODbL data pipeline. This is not a reconstruction of all Miami. The façades, windows, roof units, signage, trees, curbs, signals, lane markings and waterfront walk are **original visual interpretations**, not actual survey data or copied storefronts. No outside mesh, photograph, map tiles, font, HDRI, paid service, or run-time network request is involved.

`src/city.js` consumes projected metres (X east, Z south, Y up). Roads and polygons are built from the uploaded data. Earcut triangulates footprint contours and available courtyard holes. Deterministic seeded building families produce glass towers, pale masonry storefronts, parking decks and low wings with hand-drawn shop signs and small mechanical roof units. Road buffers, curb sections, sample crosswalks, palms, lamps and low-poly benches sit above the horizontal district datum. The actual bay/river polygon drives a locally dressed waterfront edge.

## Integration
```js
import {buildCity} from './src/city.js';
const city = buildCity({scene, map});           // load and validate map before this
// use city.colliders when constructing a single Rapier world;
// after camera update: city.update(camera);
// on unload: city.dispose();
```

Lighting, fog, camera, loading, map attribution UI and physics remain under the host app. The module adds no global listeners or physics bodies. `counts` describes built geometry, not draw calls of the full game. `colliders` are narrow optional wall proxies with `{x,z,hx,hz,yaw}`: local +X is along the wall, yaw rotates around +Y, half-extents in metres. Road-overlap checks prune proximate faces; no single AABB fills a nonrectangular lot or courtyard. The route is checked at ≤1.5 m intervals. This is not a true 3D collision model for balconies, underground levels, bridges or interiors.

Opaque palette materials and 224 m spatial batches reduce material submissions; less-detailed bands cover distant towers; scenery uses no alpha-blended glass and only tiny procedural shader layers for water and asphalt. Pass `detail:'low'` at construction if desired. `update(camera, distance=440)` hides distant prop, paint and window batches only; asphalt and building silhouettes remain. Intentional trade-off: simplified window relief at distance, static signal colors, no terrain grade/elevation, no traffic behavior here, no measured property/road inventory for individual decorations. The actual level should be assessed on the target laptop.

## Reproduce checks

```sh
node --test qa/city.test.mjs
# Optional fixture: install Playwright separately or use an existing installation.
BV_CHROME=/path/to/chrome-headless-shell node qa/city-browser.mjs
```

The fixture intercepts local data/modules, disallows all external requests, replays five route camera poses plus aerial and waterfront views, and writes visual evidence in `qa/city-captures/`. See that folder's `WEBGL-CITY.json` for exact rendered draw calls and triangles. The fixture is independent of the vehicle, race logic, checkpoints, AI, lighting pipeline and actual device FPS. It isolates scenery under fixed daylight without shadow draws. Route test and source attribution apply to the exact supplied data; run them again if you replace it.

Visual references only: [City of Miami landscape study for Margaret Pace Park and the waterfront](https://www.miami.gov/files/sharedassets/public/v/1/parks/2025_0224_mpp_outreach-remediated.pdf#page=3) conceptually informed planting clusters; [Biscayne Boulevard/Flagler streetscape poster](https://www.miami.gov/files/assets/public/v/8/document-resources/pdf-docs/capital-improvements/flagler-street-beautification-poster-final-5.0-ada.pdf) informed pavement/storefront rhythms; [City of Miami Beach art-deco guide](https://www.miamibeachfl.gov/visit-miami-beach/) informed shallow cornices, not geographic placement. No imagery or external asset bytes are redistributed.
