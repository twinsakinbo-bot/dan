# Biscayne Velocity: Brickell Test Drive

Private-hosted comparison build. Its playable world extends Downtown Miami across Brickell Avenue Bridge and preserves the original 13-checkpoint Bayfront Circuit. Includes new Pelagos throttle, tire forces, slip-driven drift smoke and skid marks, and optional synthesized engine audio.

## Run
With Node.js 24, run `npm ci` and `npm run dev`. Use `npm run build` followed by `npm run preview` for the static release.

- WASD or arrow keys to drive. Tap Space to use the handbrake; countersteer to catch the slide.
- E for a nearby interaction, L to browse landmark details while stopped, T for the time trial, C to switch camera, R to reset.
- Touch controls on compact devices. WebGL2 required. This test uses a GPU-friendly city setting on mobile or software rendering.

## Limits and sources
The city is not a full Miami reconstruction. The extension adds 177 building footprints and 25 named streets. Freedom Tower and Panorama Tower are recognizable exterior interpretations, not exact interiors. The bridge uses NOAA LiDAR deck samples with normalized heights and estimated ramp joins. No fuel/refuel simulation, full traffic AI, multiplayer or new retail services. The NPC prototypes and user-provided videos are not included.

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The map data in `public/data/` are available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); see [the data notes](docs/BRICKELL-V02-MAP.md). Original game art and code are not covered by the map data license. Upstream asset credits are bundled.
