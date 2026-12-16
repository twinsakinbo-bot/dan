import {
  AnimationMixer, Group, LoopOnce, LoopRepeat, Mesh, MeshBasicMaterial, RingGeometry,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TAU = Math.PI * 2;
// Offline presentation metadata only. It doesn't change OSM geometry or assert access.
const EXTERIORS = new Map([
  ['YVE Hotel Miami', {text: 'Hotel building on Biscayne Boulevard.', source: 'https://www.yvehotelmiami.com/contact'}],
  ['100 Biscayne', {text: 'Office tower on Biscayne Boulevard.', source: 'https://www.100biscayneblvd.com/home'}],
  ['FPL Solar Amphitheater at Bayfront Park', {text: 'Outdoor music and performance venue in Bayfront Park.', source: 'https://www.fplsolaramphitheaterbayfront.com/visit'}],
  ['Bayside Marketplace', {text: 'Waterfront shopping and dining on Biscayne Bay.', source: 'https://baysidemarketplace.com/visit/'}],
  ['Waldord Astoria Hotel & Residences', {title: 'Waldorf Astoria Hotel and Residences Miami', text: 'Hotel and residences project on Biscayne Boulevard.', source: 'https://www.skyscrapercenter.com/building/waldorf-astoria-hotel-and-residences-miami/22859'}],
]);
const CAST = [
  {
    name: 'Malik Reed', file: 'malik-reed.glb', ground: .024, speed: 1.32,
    lines: [
      'Learn the block before you chase a lap time. Brake early and let the steering settle before you get back on the throttle.',
      'If you miss the next checkpoint, come around at an easy pace. It’s no faster to fight the car.',
      'Past the towers is the bay. I’d take one quiet lap first, just to see which streets feel right.',
    ],
  },
  {
    name: 'Elena Santos', file: 'elena-santos.glb', ground: .016, speed: 1.23,
    lines: [
      'My first lap is always a slow one. Corners look completely different from behind the wheel.',
      'Keep a little room from the curb. Aim down the street you want, not at the thing you’re trying to miss.',
      'Take the Pelagos around the circuit, then come back for a second run. Same streets, very different drive when you know them.',
    ],
  },
];
const bound = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const angle = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
const isPoint = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const insideBox = (p, b, pad = 0) => !b || (p[0] >= b.minX + pad && p[0] <= b.maxX - pad
  && p[1] >= b.minZ + pad && p[1] <= b.maxZ - pad);
function label(v) {
  return typeof v === 'string' ? v.replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu, '').trim().slice(0, 110) : '';
}
function nearest(p, a, b) {
  const x = b[0] - a[0], z = b[1] - a[1], d = x * x + z * z;
  return d ? lerp(a, b, bound(((p[0] - a[0]) * x + (p[1] - a[1]) * z) / d, 0, 1)) : a;
}
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function asPolygon(r) {
  const p = r?.points?.filter(isPoint) || [];
  if (p.length < 3) return null;
  const b = {minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity};
  for (const [x, z] of p) {
    b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x);
    b.minZ = Math.min(b.minZ, z); b.maxZ = Math.max(b.maxZ, z);
  }
  return {name: label(r.name), p, b};
}
function inPolygon(p, poly, margin) {
  if (!insideBox(p, poly.b, -margin)) return false;
  let result = false;
  for (let i = 0, j = poly.p.length - 1; i < poly.p.length; j = i++) {
    const a = poly.p[i], b = poly.p[j];
    if (margin && dist(p, nearest(p, a, b)) < margin) return true;
    if ((a[1] > p[1]) !== (b[1] > p[1])
      && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1])) result = !result;
  }
  return result;
}
function visible(a, b, polygons) {
  for (const q of polygons) {
    const bb = q.b;
    if (bb.minX > Math.max(a[0], b[0]) || bb.maxX < Math.min(a[0], b[0])
      || bb.minZ > Math.max(a[1], b[1]) || bb.maxZ < Math.min(a[1], b[1])) continue;
    for (let i = 0, j = q.p.length - 1; i < q.p.length; j = i++) {
      const c = q.p[i], d = q.p[j];
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return false;
    }
  }
  return true;
}
// Build two short patrols on dry road shoulders, away from neighboring lanes
// and map footprints, and mark actual named exteriors independently of NPCs.
function layout(map, origin) {
  const blocks = (map.buildings || []).map(asPolygon).filter(Boolean);
  const water = (map.water || []).map(asPolygon).filter(Boolean);
  const solid = [...blocks, ...water];
  const safe = (p, margin = .5) => insideBox(p, map.bounds, 1) && !solid.some(q => inPolygon(p, q, margin));
  const p0 = [map.spawn?.x, map.spawn?.z];
  const spawn = isPoint(p0) ? p0 : origin;
  const segs = [];
  for (const path of map.roads || []) {
    const pts = path.points || [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (!isPoint(a) || !isPoint(b)) continue;
      const length = dist(a, b), d = dist(spawn, nearest(spawn, a, b));
      if (length < .5 || d > 540) continue;
      segs.push({a, b, length, d, width: bound(Number(path.width) || 8, 1, 36),
        publicStreet: !path.indoor && !path.bridge && !path.layer && !['private', 'no'].includes(path.access)});
    }
  }
  segs.sort((a, b) => a.d - b.d);
  function walkable(p) {
    return safe(p) && !segs.some(r => {
      const t = r.width * .5 + .35;
      if (p[0] < Math.min(r.a[0], r.b[0]) - t || p[0] > Math.max(r.a[0], r.b[0]) + t
        || p[1] < Math.min(r.a[1], r.b[1]) - t || p[1] > Math.max(r.a[1], r.b[1]) + t) return false;
      return dist(p, nearest(p, r.a, r.b)) < t;
    });
  }
  const routes = [];
  for (const r of segs.slice(0, 240)) {
    if (!r.publicStreet || r.length < 11) continue;
    const mid = dist(r.a, nearest(spawn, r.a, r.b));
    const n = Math.min(18, r.length - 2);
    const t = bound(mid - n * .5, 1, r.length - n - 1) / r.length;
    for (const side of [1, -1]) {
      const pavement = r.width >= 12 ? 2.53 : r.width > 6 ? 1.86 : r.width > 4.6 ? 1.28 : .77;
      const w = (r.width * .5 + pavement * .82) * side;
      const ox = w * (r.b[1] - r.a[1]) / r.length, oz = w * (r.a[0] - r.b[0]) / r.length;
      const nodes = [t, t + n / r.length].map(f => lerp(r.a, r.b, f)).map(p => [p[0] + ox, p[1] + oz]);
      const middle = lerp(...nodes, .5), samples = Math.ceil(n * 2);
      if (!visible(...nodes, solid)) continue;
      if (Array.from({length: samples + 1}, (_, i) => lerp(...nodes, i / samples)).some(p => !walkable(p))) continue;
      routes.push({nodes, middle, surfaceY: .047, score: Math.abs(dist(middle, spawn) - 18)});
    }
  }
  routes.sort((a, b) => a.score - b.score);
  const selected = [];
  for (const r of routes) {
    if (selected.every(s => dist(s.middle, r.middle) >= 13)) selected.push(r);
    if (selected.length >= CAST.length) break;
  }
  // Handle small map crops without putting the character in a road or a building.
  for (let i = 0; i < 36 && selected.length < CAST.length; i++) {
    const t = TAU * i / 12, d = 8 + Math.floor(i / 12) * 7;
    const p = [spawn[0] + Math.cos(t) * d, spawn[1] + Math.sin(t) * d];
    if (walkable(p) && selected.every(s => dist(s.middle, p) >= 12)) selected.push({nodes: [p], middle: p, surfaceY: -.038});
  }
  function frontage(b) {
    const center = [(b.b.minX + b.b.maxX) / 2, (b.b.minZ + b.b.maxZ) / 2];
    const nearby = segs.map(r => ({r, d: dist(center, nearest(center, r.a, r.b))}))
      .filter(i => i.r.publicStreet && i.d < 130).sort((a, b) => a.d - b.d).slice(0, 16);
    let best;
    for (const {r} of nearby) {
      for (let i = 0, j = b.p.length - 1; i < b.p.length; j = i++) {
        if (dist(b.p[i], b.p[j]) < 1) continue;
        for (const t of [.2, .5, .8]) {
          const edge = lerp(b.p[i], b.p[j], t), curb = nearest(edge, r.a, r.b), d = dist(edge, curb);
          if (d < 3 || d > 45) continue;
          const p = lerp(edge, curb, Math.min(d * .33, 2.1) / d), score = d + dist(p, spawn) * .05;
          if ((!best || score < best.score) && safe(p) && visible(p, curb, solid)) best = {p, score};
        }
      }
    }
    return best?.p;
  }
  const anchors = [], names = new Set();
  const ordered = blocks.filter(b => b.name).sort((a, b) =>
    dist([a.b.minX, a.b.minZ], spawn) - dist([b.b.minX, b.b.minZ], spawn));
  for (const b of ordered) {
    if (names.has(b.name.toLowerCase())) continue;
    const p = frontage(b);
    if (!p) continue;
    names.add(b.name.toLowerCase());
    const note = EXTERIORS.get(b.name);
    anchors.push({kind: 'landmark', title: note?.title || b.name, pos: p, radius: 15, 
      text: (note?.text || 'Mapped in OpenStreetMap.') + ' Simplified game exterior; not a visitor entrance or access guide.'});
    if (anchors.length >= 20) break;
  }
  const extra = (map.garages || []).map(g => [g.x, g.z]).find(p => isPoint(p) && walkable(p));
  const p = extra || routes.find(r => selected.every(s => dist(r.middle, s.middle) > 15)
    && anchors.every(a => dist(r.middle, a.pos) > 13))?.middle;
  if (p) anchors.push({kind: 'garage', title: 'Biscayne Service Bay (game location)', pos: p, radius: 12,
    text: 'Mechanic: “Get comfortable with the car before the timed run.” This is a fictional roadside service stop, not an enterable garage.'});
  return {solid, selected, anchors};
}

function playerXZ(input) {
  const p = typeof input === 'function' ? input() : input;
  return Number.isFinite(p?.x) && Number.isFinite(p?.z) ? [p.x, p.z] : null;
}
function release(model) {
  const resources = new Set(), images = new Set();
  model.traverse(o => {
    if (o.geometry) resources.add(o.geometry);
    if (o.skeleton) resources.add(o.skeleton);
    const materials = o.material ? Array.isArray(o.material) ? o.material : [o.material] : [];
    for (const mat of materials) {
      resources.add(mat);
      for (const tex of Object.values(mat)) if (tex?.isTexture) {
        resources.add(tex); images.add(tex.image);
      }
    }
  });
  for (const item of resources) item.dispose?.();
  for (const image of images) image?.close?.();
}
function play(actor, name) {
  const next = actor.actions.get(name);
  if (!next || actor.active === next) return;
  next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play();
  if (actor.active) next.crossFadeFrom(actor.active, .22, false);
  actor.active = next;
}
function face(actor, yaw, dt) {
  const diff = Math.atan2(Math.sin(yaw - actor.node.rotation.y), Math.cos(yaw - actor.node.rotation.y));
  actor.node.rotation.y += diff * (1 - Math.exp(-dt * 10));
}

export function createInteractions({scene, map, playerPosition}) {
  const {solid, selected, anchors} = layout(map, playerXZ(playerPosition) || [0, 0]);
  const group = new Group();
  group.name = 'Downtown • street interactions';
  scene.add(group);
  const ring = new RingGeometry(.47, .55, 32).rotateX(-Math.PI / 2);
  const mat = new MeshBasicMaterial({color: 0x54cace, transparent: true, opacity: .66, depthWrite: false});
  const garage = new MeshBasicMaterial({color: 0xffb95d, transparent: true, opacity: .82, depthWrite: false});
  for (const a of anchors) {
    a.marker = new Mesh(ring, a.kind === 'garage' ? garage : mat);
    a.marker.name = a.title;
    a.marker.position.set(a.pos[0], .055, a.pos[1]);
    a.marker.visible = false;
    group.add(a.marker);
  }
  const people = [], loader = new GLTFLoader();
  let disposed = false, open = true, cooldown = 0, age = 0;
  let loaded = null;
  const ready = Promise.all(selected.map(async (route, i) => {
    const info = CAST[i];
    try {
      const url = new URL('assets/npc/' + info.file, globalThis.document?.baseURI || 'http://localhost/').href;
      const {scene: model, animations} = await loader.loadAsync(url);
      if (disposed) { release(model); return {name: info.name, status: 'disposed'}; }
      if (!['idle', 'walk', 'talk', 'wave'].every(n => animations.some(a => a.name === n))) {
        release(model); return {name: info.name, status: 'missing-clips'};
      }
      model.name = info.name;
      model.traverse(o => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.receiveShadow = true; } });
      const node = new Group(), path = route.nodes, y = info.ground + route.surfaceY;
      node.name = info.name + ' • route';
      const initial = path.length === 2 ? lerp(...path, i ? .59 : .35) : path[0];
      node.position.set(initial[0], y, initial[1]);
      const to = i ? 0 : 1;
      if (path.length > 1) node.rotation.y = angle(initial, path[to]);
      node.add(model); group.add(node);
      const mixer = new AnimationMixer(model), actions = new Map();
      for (const anim of animations) actions.set(anim.name, mixer.clipAction(anim).setLoop(LoopRepeat, Infinity));
      const wave = actions.get('wave');
      wave.setLoop(LoopOnce, 1); wave.clampWhenFinished = true;
      const actor = {node, model, mixer, actions, active: null, info, path, y, to, pos: initial.slice(),
        kind: 'npc', title: info.name, radius: 10.4, dialogue: 0, wait: 1.8 + i * .9, speaking: 0, waving: 0, greeted: false};
      people.push(actor); play(actor, 'idle');
      return {name: info.name, status: 'ready', position: initial.slice(), route: path.map(p => p.slice())};
    } catch (error) {
      // Character streaming failures must not break driving or context labels.
      return {name: info.name, status: 'load-error', error: String(error?.message || error)};
    }
  })).then(status => { loaded = status; return status; });
  function closest() {
    if (!open || disposed) return null;
    const p = playerXZ(playerPosition);
    if (!p) return null;
    let chosen = null, score = Infinity;
    for (const a of [...people, ...anchors]) {
      const d = dist(p, a.pos);
      const tier = a.kind === 'landmark' ? 3.4 : a.kind === 'garage' ? 1.6 : 0;
      if (d <= a.radius && d + tier < score && visible(a.pos, p, solid)) {
        chosen = a; score = d + tier;
      }
    }
    return chosen;
  }
  function update(dt, {canInteract = true} = {}) {
    if (disposed) return;
    open = !!canInteract;
    const step = Number.isFinite(dt) ? bound(dt, 0, .1) : 0;
    cooldown = Math.max(0, cooldown - step);
    age += step;
    const p = playerXZ(playerPosition);
    if (!p) return;
    for (const o of people) {
      const d = dist(p, o.pos);
      o.node.visible = d < 120;
      if (!o.node.visible) continue;
      if (d > 15) o.greeted = false;
      if (o.speaking > 0 || o.waving > 0) {
        const talking = o.speaking > 0;
        if (talking) o.speaking -= step; else o.waving -= step;
        play(o, talking ? 'talk' : 'wave'); face(o, angle(o.pos, p), step);
      } else if (!o.greeted && open && d < 8 && visible(o.pos, p, solid)) {
        o.greeted = true;
        o.waving = o.actions.get('wave').getClip().duration * .90;
        play(o, 'wave'); face(o, angle(o.pos, p), step);
      } else if (o.wait > 0 || o.path.length < 2) {
        o.wait -= step; play(o, 'idle');
      } else {
        const target = o.path[o.to], yaw = angle(o.pos, target);
        const remaining = dist(o.pos, target), advance = o.info.speed * step;
        const turn = Math.cos(yaw - o.node.rotation.y);
        face(o, yaw, step);
        if (turn < .67) play(o, 'idle');
        else {
          play(o, 'walk');
          if (remaining <= advance) {
            o.pos = target.slice(); o.to = 1 - o.to; o.wait = 1.25;
          } else o.pos = lerp(o.pos, target, advance / remaining);
          o.node.position.set(o.pos[0], o.y, o.pos[1]);
        }
      }
      o.mixer.update(step);
    }
    const target = closest();
    for (const a of anchors) {
      a.marker.visible = dist(p, a.pos) < 65;
      const scale = a === target ? 1.32 + Math.sin(age * 3.5) * .15 : 1;
      a.marker.scale.set(scale, 1, scale);
    }
  }
  function prompt() {
    const a = closest();
    if (!a) return '';
    const action = a.kind === 'npc' ? 'Talk to ' : a.kind === 'garage' ? 'Visit ' : 'View ';
    return 'E · ' + action + a.title;
  }
  function interact() {
    const a = closest();
    if (!a || cooldown > 0) return null;
    cooldown = .40;
    if (a.kind !== 'npc') return {title: a.title, text: a.text, kind: a.kind};
    a.speaking = 3.75; a.waving = 0; a.greeted = true; play(a, 'talk');
    return {title: a.title, text: a.info.lines[a.dialogue++ % a.info.lines.length], kind: a.kind};
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const o of people) {
      o.mixer.stopAllAction(); o.mixer.uncacheRoot(o.model); release(o.model);
    }
    group.removeFromParent();
    ring.dispose(); mat.dispose(); garage.dispose();
    people.length = 0;
  }

  function snapshot() {
    const p = playerXZ(playerPosition);
    const details = a => a ? {kind: a.kind, name: a.title, x: a.pos[0], z: a.pos[1], distance: p ? dist(p, a.pos) : null} : null;
    return {ready: loaded !== null, statuses: loaded?.map(({name, status}) => ({name, status})) || [],
      nearest: details(closest()), npcs: people.map(o => ({...details(o), clip: o.active?.getClip().name})),
      landmarks: anchors.map(details)};
  }
  return {update, interact, prompt, dispose, ready, snapshot};
}
