/** Offline Downtown Miami map. No tiles, remote queries, geolocation or live geodata. */
export const MAP_URL = new URL('data/miami-v02.json', globalThis.document?.baseURI ?? 'http://localhost/');
export const LANDMARKS_URL = new URL('brickell-landmarks.json', MAP_URL);
export const MAP_ATTRIBUTION_URL = 'https://www.openstreetmap.org/copyright';
export const MAP_DATA_LICENSE_URL = 'https://opendatacommons.org/licenses/odbl/1-0/';

const finite = Number.isFinite;
const point = p => Array.isArray(p) && p.length === 2 && p.every(finite);
const path = (o, min) => Array.isArray(o?.points) && o.points.length >= min && o.points.every(point);
export function validateMap(map) {
  const {roads, buildings, water, spawn, checkpoints, bounds, attribution} = map ?? {};
  if (map?.version !== 1 || !Array.isArray(roads) || !roads.length || !Array.isArray(buildings) || !buildings.length || !Array.isArray(water) || !water.length || !Array.isArray(checkpoints) || checkpoints.length < 3 || typeof attribution !== 'string') {
    throw new Error('Miami map data is missing its roads, buildings, water, route or attribution.');
  }
  if (roads.some(r => !path(r, 2) || !finite(r.width) || r.width <= 0) ||
      buildings.some(r => !path(r, 3) || !finite(r.height) || r.height <= 0) ||
      water.some(r => !path(r, 3)) ||
      checkpoints.some(p => !finite(p?.x) || !finite(p?.z))) {
    throw new Error('Miami map contains invalid coordinates or dimensions.');
  }
  if (![spawn?.x, spawn?.z, spawn?.yaw, bounds?.minX, bounds?.maxX, bounds?.minZ, bounds?.maxZ].every(finite) || bounds.maxX <= bounds.minX || bounds.maxZ <= bounds.minZ) {
    throw new Error('Miami map contains an invalid spawn or district extent.');
  }
  return map;
}
export async function loadMap(url = MAP_URL) {
  const response = await fetch(url, {credentials:'same-origin'});
  if (!response.ok) throw new Error(`Miami map file unavailable (HTTP ${response.status}). Open the game through the included local server.`);
  const raw = validateMap(await response.json());
  if (!raw.expansion || new URL(url, MAP_URL).href !== MAP_URL.href) return raw;
  // Separate small editorial facts (independent sources); no third-party runtime request.
  let landmarks = [];
  try {
    const index = await fetch(LANDMARKS_URL, {credentials:'same-origin'});
    if(index.ok){
      const rows = await index.json();
      const ids = new Set(raw.buildings.map(b=>b.id));
      if(Array.isArray(rows)) landmarks=rows.filter(b=>ids.has(b?.buildingId) && typeof b.title==='string' && Number.isFinite(b.heightArchitecturalM));
    }
  } catch {}
  return {...raw, landmarks};
}
