# Biscayne Velocity: First Drive

An original browser racing game with a playable Downtown Miami waterfront district. Drive the Pelagos R in free drive, run a 13-checkpoint Bayfront Circuit, and stop to talk with two pedestrians or inspect named buildings from outside.

## Run
Use Node.js 24 and npm. Run `npm ci` then `npm run dev`. To check the deployable static build, run `npm run build` then `npm run preview`.

- Drive: WASD or arrow keys. Space is the handbrake.
- Interact: E. Time trial: T. Camera: C. Reset: R. Pause: Escape.
- Touch controls are visible on supported pointer devices. WebGL2 required. Desktop hardware acceleration recommended.

## Coverage and credits
The map is one part of Downtown Miami; it is not a full reconstruction. It uses real OpenStreetMap street alignments and 422 building footprints, with original game façades and some approximate heights. Landmark cards are exterior interactions, not fully enterable interiors, and the service bay is fictional.

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The map database and derivatives in `public/data/` are offered under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [map data and reproduction notes](docs/MIAMI-MAP.md). The original game code and game art are not covered by that data license. Upstream asset notices are under `public/assets`; no proprietary reference video or images are included.

First Drive is a local single-player prototype. It does not include a full-city map, traffic AI, multiplayer, or exact building interiors. No login, analytics, external tile APIs, or runtime paid services are required.
