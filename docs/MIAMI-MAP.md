# Biscayne Velocity · Downtown Miami map slice

**Geographic coverage:** south 25.7686°, west −80.1995°, north 25.7832°, east −80.1815° (WGS84). About 1.804 × 1.617 km, spanning selected Downtown Miami streets, part of Brickell and the adjacent bay and river. It is not a full Miami map. **Bayfront Circuit** is a game-authored, 1,311.59 m closed route on actual source centerlines: Biscayne Boulevard → Northeast 6th Street → Northeast 2nd Avenue → Northeast 2nd Street. There are 13 ordered checkpoint gates, including the last gate at the spawn.

## Data and license

**© OpenStreetMap contributors.** Geo data and the derivative map database in `public/data` are available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep this notice and links. The rendered game/map is distinct from these data files. Provide the derivative database or a machine-readable reproduction route alongside public use as required by ODbL. Link persistent map credit in the HUD or accessible information panel to [OpenStreetMap copyright](https://www.openstreetmap.org/copyright). Use [OSMF attribution guidance](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) when changing presentation. Do not fetch map tiles or textures from OSM; none are included here. The game does not request location or query off-site map services.

- Downloaded **2026-12-16 UTC** from the [official OSM bounding-box API](https://api.openstreetmap.org/api/0.6/map?bbox=-80.1995,25.7686,-80.1815,25.7832) and [full Miami River multipolygon relation 10054043](https://api.openstreetmap.org/api/0.6/relation/10054043/full). These URLs return newer mutable data on future requests. Exact original-response SHA256 values are in `public/data/downtown-miami.proof.json`.
- `public/data/source/downtown-miami.osm.gz` and `miami-river.osm.gz` are retained source snapshots stripped of editor identifiers, timestamps/changesets and non-render tags by `scripts/sanitize-osm-input.py`. They retain geographic node/way/relation IDs, topology and the tags used for this map. See `public/data/source/SHA256SUMS.txt`.
- `public/data/downtown-miami.json` is the complete, openly available runtime derivative. It is self-contained JSON, not encrypted, service-dependent or subject to further terms. Includes source links/hashes and local projection metadata. SHA256 of the current runtime derivative is `21bbf852fd31a26db95a67c05b6e413d132db13366e7149f5bcf68e1846ff40c`.
- [Miami-Dade County public GIS](https://opendata.miamidade.gov/) was investigated. The first responsive footprint layer was a benchmarking-program subset; no County layer was merged or shipped. The OSM source supplies the actual included footprints. Public read access alone is not taken as confirmed reuse permission.
- Roads follow OSM centerlines and junction nodes. Reported `widthSource` distinguishes mapped widths, lane-based estimates and class defaults. Some private service roads appear as geographic context (tagged `access`), but the circuit does not use them. Tunnels, limited-access highways and pedestrian ways are excluded from this map layer. `bridge` and `layer` are hints, not a surveyed elevation mesh. The playable loop uses ground-level roads only.
- 422 building footprints: 258 with mapped height, 40 estimated from storeys, 124 placeholders. Names appear only where supplied by OSM. There are no reproduced façades or claimed exact elevations/interiors. Rendered buildings, materials, road graphics and decoration are art approximations. Double-check names, grades and setbacks before adding street-level identity details.
- Query window may omit features that cross the edge without an in-window OSM node. The water mesh was formed from the mapped coastline plus the clipped river relation; coast across the district boundary is a clipped edge, not a finding about the entire bay.

## Rebuild offline

The current output is static; no re-fetching is needed when launching. With Python 3 plus GDAL and GEOS bindings (e.g. Debian `python3-gdal`; built with GDAL 3.10.3 and GEOS 3.13), rebuild to a temporary directory first. This preserves geographic and route fields byte-for-byte after parsing; the `source.*Sha256` values update to match the input bytes supplied rather than incorrectly attributing original API response checksums to sanitized sources.

```sh
/usr/bin/python3 scripts/build-downtown-map.py \
  public/data/source/downtown-miami.osm.gz /tmp/downtown-miami.json \
  --river public/data/source/miami-river.osm.gz

/usr/bin/python3 scripts/verify-downtown-map.py
```

The verification reconstructs the route as 59 directed source edges, validates the applicable mapped turn restriction, computes 1,311.59 m route length and ≤ 0.008 m maximum checkpoint-centerline error, and checks that the centerline does not intersect mapped building footprints or water. `docs/downtown-map-verification.json` holds output. This is digital map validation, not a game performance measurement or a substitute for navigating real public roads and checking live street conditions.

## Integration and expansion

Fetch the same-origin map through `src/map.js` and a local/static web server. X increases east, Z south, Y up. Coordinates are local metres around `[-80.1905, 25.7759]`; yaw is in radians, 0 points toward +Z. A `points` polygon is an unclosed exterior ring with optional `holes`. The `route` array starts and ends at the spawn, includes the actual bends, and differs from the sparser trigger gates in `checkpoints`. Buildings and water share source IDs with namespace; use IDs and a stable feature fragment key after clipping. Keep the rendered map manifest and proof in sync when changing definition.

Next district: extend west into Overtown or south into Brickell as bounded ~0.5–1 km chunks, not a citywide live query. Use a regional ODbL extract to preprocess offline, fixed local projection, shared clipped border nodes and margin/feature ownership keys; keep one driving/collision graph and use bridges as explicit layered connections. Ship a small chunk manifest with hash, bounding extent, neighbor IDs, build stage and reciprocal edges. Stream meshes around the player, use simpler far-building silhouettes and erase collision bodies only outside the active safety ring. Measure full neighborhood load, bridge clearances, transitions and sustained FPS on the Lenovo before claiming broader coverage.
