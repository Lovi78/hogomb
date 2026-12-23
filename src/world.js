// Grows a world from a name: same name, same globe, on every machine.
import { makeRng, makeNoise2, normalizeName } from './rng.js';
import { Mesh, MAT, heightMap, rgb } from './mesh.js';
import * as M from './models.js';
import { TAU, clamp, lerp, smoothstep, xfPoint, chain, translate, rotY, rotX, rotZ, scale } from './math.js';

export const FLOOR = -0.42, LAND = 0.87, MAP = 256, TRACK = 0.755;

export const WORLDS = {
  village: { weight: 30, houses: [7, 10], trees: [34, 52], bare: 0.4, hill: 0.05, pond: 0.65, train: 0.2, church: 1, spire: 'onion', greens: ['#2c5b3c', '#2a4f3a'] },
  alpine: { weight: 27, houses: [6, 9], trees: [80, 110], bare: 0.03, hill: 0.17, pond: 0.4, train: 0.35, church: 0.85, spire: 'needle', greens: ['#1c5a3a', '#2a6a40', '#184a38'] },
  nordic: { weight: 23, houses: [8, 11], trees: [40, 60], bare: 0.12, hill: 0.08, pond: 1, train: 0.1, church: 0.6, spire: 'pyramid', greens: ['#234f45', '#2b5748'] },
  town: { weight: 20, houses: [12, 15], trees: [22, 34], bare: 0.3, hill: 0.03, pond: 0.35, train: 1, church: 1, spire: 'onion', greens: ['#27543c'] },
};

// Colours of the hour inside each globe, and of the room it stands in.
export const MOODS = {
  night: { weight: 26, sky: ['#050d28', '#24478c'], key: ['#a9c6ff', 0.95], amb: ['#3d5fa8', '#1a2140'], amt: 0.5, room: ['#0d1a3a', '#1d3566'], bokeh: ['#ffb35c', '#ff7a4d', '#ffd99a'], table: '#3a2430', ink: '#f3f0e6', stars: 1, aurora: 0, windows: 1.25 },
  dawn: { weight: 20, sky: ['#4f63ae', '#f7a688'], key: ['#ffc9a0', 1.12], amb: ['#9a86c4', '#5c4256'], amt: 0.5, room: ['#7c4560', '#d98d7e'], bokeh: ['#ffe0b0', '#ffc2a8', '#fff1d8'], table: '#7a4038', ink: '#fff6ee', stars: 0.15, aurora: 0, windows: 0.9 },
  morning: { weight: 18, sky: ['#5f9fd8', '#bfdcf0'], key: ['#ffeccb', 1.12], amb: ['#8fbbe6', '#6d7a90'], amt: 0.5, room: ['#8fb6d0', '#cfe0ea'], bokeh: ['#ffffff', '#fff3cf', '#d5ecff'], table: '#a87a56', ink: '#16293c', stars: 0, aurora: 0, windows: 0.55 },
  dusk: { weight: 21, sky: ['#2a1f5c', '#f0795a'], key: ['#ffb08c', 0.95], amb: ['#6f63b8', '#4a2c48'], amt: 0.55, room: ['#2f1c4e', '#803a5e'], bokeh: ['#ffcf7a', '#ff8f5e', '#ffb0a0'], table: '#4d2433', ink: '#fdf0e6', stars: 0.5, aurora: 0, windows: 1.15 },
  aurora: { weight: 15, sky: ['#04121f', '#0f4450'], key: ['#a5f0d8', 1.05], amb: ['#2f8087', '#12282f'], amt: 0.66, room: ['#062429', '#11524f'], bokeh: ['#ffd08a', '#9df5cf', '#ffe9b8'], table: '#22322f', ink: '#eefaf2', stars: 1, aurora: 1, windows: 1.25 },
};

const GUESTS = [
  ['fox', 14], ['deer', 14], ['snowman', 13], ['cat', 12], ['hedgehog', 10], ['bear', 9],
  ['sleigh', 7], ['whale', 6], ['globe', 6], ['dragon', 5], ['ufo', 4],
];

const PALETTE = {
  village: { wall: ['#efe6d2', '#f3efe6', '#ead9a8', '#c9d8de', '#e8c9b0'], tiles: ['#8f3f2c', '#7a3527', '#9c5237', '#8a7350'], trim: '#f4efe4', shutters: ['#3c6b4c', '#2f5d86', null, '#7a3a2a'] },
  alpine: { wall: ['#e9dfcc', '#8a5a38', '#a06a41', '#efe6d6'], tiles: ['#4a3a34', '#5d4438', '#3f4348'], trim: '#6b442b', shutters: ['#2f6b4a', '#a02c2c', null] },
  nordic: { wall: ['#a5332b', '#c98a2b', '#2f5d7c', '#e9e2d2', '#7c2a2a', '#4f7a63'], tiles: ['#33383f', '#4a4f57', '#3a2f30'], trim: '#f6f2ea', shutters: [null] },
  town: { wall: ['#e7b8a0', '#e9d59b', '#a9c7c0', '#c7a6bb', '#efe3cd', '#9fb6cf', '#d9896a'], tiles: ['#8a3b2a', '#703026', '#4a4f57', '#a1553a'], trim: '#f6efe2', shutters: [null, null, '#3c5b6b'] },
};
const BULBS = [['#ff4438', '#ffd257', '#4fd67a', '#4aa3ff', '#ff7ad0'], ['#ffd98a', '#fff0c4', '#ffc25a'], ['#ff4a3c', '#fff2d0'], ['#7ec8ff', '#ffffff', '#b8a4ff']];

export function growWorld(name) {
  const seed = normalizeName(name) || 'hógömb';
  const rng = makeRng(seed), noise = makeNoise2(seed + '/land');
  const kind = rng.weighted(Object.entries(WORLDS).map(([k, w]) => [k, w.weight]));
  const mood = rng.weighted(Object.entries(MOODS).map(([k, w]) => [k, w.weight]));
  const guest = rng.weighted(GUESTS);
  const W = WORLDS[kind], P = PALETTE[kind];
  const hasTrain = rng.chance(W.train), hasPond = guest === 'whale' || rng.chance(W.pond);
  const info = { name: seed, kind, mood, guest, houses: 0, trees: 0, lamps: 0, skaters: 0, train: hasTrain, church: false, windows: 0 };

  // ---- the lie of the land ------------------------------------------------
  const hillAt = rng.range(0, TAU), hillAmt = W.hill * rng.range(0.75, 1.2);
  const sea = kind === 'nordic';
  const pa = hillAt + Math.PI + rng.range(-0.7, 0.7), pr = sea ? 0.6 : rng.range(0.44, 0.52);
  const pond = hasPond ? { x: Math.cos(pa) * pr, z: Math.sin(pa) * pr, rx: sea ? 0.3 : rng.range(0.15, 0.19), rz: sea ? 0.2 : rng.range(0.11, 0.14), a: -pa + Math.PI / 2, y: FLOOR - 0.012 } : null;
  if (pond && hasTrain) { const s = 0.4 / pr; pond.x *= s; pond.z *= s; pond.rx = Math.min(pond.rx, 0.17); pond.rz = Math.min(pond.rz, 0.12); }
  const pads = [];
  const pondDist = (x, z) => { // 1 on the shore
    const dx = x - pond.x, dz = z - pond.z, c = Math.cos(pond.a), s = Math.sin(pond.a);
    const u = (dx * c - dz * s) / pond.rx, v = (dx * s + dz * c) / pond.rz;
    return Math.hypot(u, v) * (1 + 0.07 * Math.sin(3 * Math.atan2(v, u) + pa));
  };
  const land = (x, z) => {
    const r = Math.hypot(x, z), a = Math.atan2(z, x);
    const lobe = Math.max(0, Math.cos(a - hillAt)) ** 1.5 * smoothstep(0.34, 0.74, r) * (1 - 0.35 * smoothstep(0.74, LAND, r));
    let y = FLOOR + hillAmt * lobe + smoothstep(0.2, 0.5, r) * (0.014 * noise(x * 3, z * 3) + 0.006 * noise(x * 8, z * 8) + 0.008);
    for (const p of pads) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r * 1.7) y = lerp(p.y, y, smoothstep(p.r * 0.95, p.r * 1.7, d));
    }
    if (hasTrain) y = lerp(FLOOR + 0.006, y, smoothstep(0.035, 0.1, Math.abs(r - TRACK)));
    if (pond) { const d = pondDist(x, z); if (d < 1.6) y = lerp(pond.y - 0.02 * (1 - smoothstep(0.7, 1.0, d)), y, smoothstep(0.96, 1.6, d)); }
    return y;
  };

  // ---- who stands where ---------------------------------------------------
  const spots = []; // circles that are taken: {x, z, r, what}
  const free = (x, z, r, gap = 0.012) => {
    const d = Math.hypot(x, z);
    if (d + r > 0.82) return false;
    if (hasTrain && Math.abs(d - TRACK) < r + 0.042) return false;
    if (pond && pondDist(x, z) < 1 + (r + 0.02) / Math.min(pond.rx, pond.rz)) return false;
    return spots.every((s) => Math.hypot(x - s.x, z - s.z) >= r + s.r + gap);
  };
  const take = (x, z, r, what) => { spots.push({ x, z, r, what }); };
  const find = (r, lo, hi, tries, gap, prefer) => {
    for (let i = 0; i < tries; i++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.range(lo * lo, hi * hi)), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if ((!prefer || prefer(x, z, a, d)) && free(x, z, r, gap)) return [x, z, a];
    }
    return null;
  };

  const m = new Mesh(), lights = [], smoke = [], clocks = [], roads = [], dyn = [];
  const outer = hasTrain ? 0.66 : 0.76;
  const addLights = (list, colour) => { for (const l of list) { const p = xfPoint(m.m, l); lights.push({ x: p[0], y: p[1], z: p[2], i: l[3], c: colour }); } };
  const WARM = [1, 0.56, 0.2], LAMP = [1, 0.64, 0.3];

  // the square with its tree
  const treeH = rng.range(0.3, 0.38), bulbs = rng.pick(BULBS);
  take(0, 0, 0.135, 'tree');
  m.in(0, land(0, 0), 0, () => addLights(M.christmasTree(m, treeH, rng, bulbs), LAMP));

  const jobs = [];
  if (rng.chance(W.church)) {
    let best = null;
    for (let i = 0; i < 60 && !best; i++) {
      const a = hillAt + rng.range(-1.2, 1.2) * (1 + i / 20), d = rng.range(0.36, 0.44), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (free(x, z, 0.15)) best = [x, z, a];
    }
    if (best) {
      const [x, z] = best; info.church = true;
      take(x, z, 0.15, 'church'); pads.push({ x, z, r: 0.15, y: land(x, z) });
      const wall = kind === 'nordic' ? '#f1ece2' : rng.pick(['#f1e8d3', '#efd9a0', '#f3efe6']);
      jobs.push(() => m.in(x, land(x, z), z, () => {
        const o = M.church(m, { wall, tiles: rng.pick(P.tiles), trim: '#f6f1e4', spire: W.spire, dome: W.spire === 'onion' ? '#3f7f73' : rng.pick(P.tiles) }, rng);
        addLights(o.lights, WARM);
        for (const c of o.clock) { const p = xfPoint(m.m, c); clocks.push([...p, c[3] + Math.atan2(-x, -z)]); }
      }, Math.atan2(-x, -z)));
      roads.push([x * 0.62, z * 0.62, 0, 0]);
    }
  }
  if (kind === 'nordic') {
    const s = find(0.05, 0.6, outer, 400, 0.01, (x, z) => pondDist(x, z) < 1.9);
    if (s) { take(s[0], s[1], 0.05, 'lighthouse'); pads.push({ x: s[0], z: s[1], r: 0.05, y: land(s[0], s[1]) + 0.012 }); jobs.push(() => m.in(s[0], land(s[0], s[1]), s[1], () => addLights([M.lighthouse(m)], LAMP))); }
  }
  const wanted = rng.int(...W.houses);
  for (let i = 0; i < wanted; i++) {
    let o;
    if (kind === 'town') { const w = rng.range(0.066, 0.084), floors = rng.pick([2, 3, 3, 4]); o = { w, d: rng.range(0.07, 0.09), h: floors * 0.036, floors, roof: rng.range(0.045, 0.062), turn: rng.chance(0.65) }; }
    else if (kind === 'village') o = { w: rng.range(0.105, 0.15), d: rng.range(0.066, 0.08), h: rng.range(0.044, 0.052), roof: rng.range(0.042, 0.054) };
    else if (kind === 'alpine') { const floors = rng.pick([1, 2, 2]); o = { w: rng.range(0.09, 0.12), d: rng.range(0.085, 0.105), h: 0.022 + floors * 0.033, floors, roof: rng.range(0.044, 0.054), turn: rng.chance(0.6), timber: true, gable: '#7d5233' }; }
    else { const floors = rng.pick([1, 1, 2]); o = { w: rng.range(0.08, 0.115), d: rng.range(0.066, 0.08), h: 0.014 + floors * 0.036, floors, roof: rng.range(0.055, 0.072), turn: rng.chance(0.35) }; }
    Object.assign(o, { wall: rng.pick(P.wall), tiles: rng.pick(P.tiles), trim: P.trim, shutters: rng.pick(P.shutters) });
    const r = Math.hypot(o.w, o.d) / 2 + 0.004, s = find(r, 0.27, outer - 0.02, 260, 0.022);
    if (!s) continue;
    const [x, z] = s, ry = Math.atan2(-x, -z) + rng.range(-0.35, 0.35);
    take(x, z, r, 'house'); pads.push({ x, z, r, y: land(x, z) }); info.houses++;
    const [dx, dz] = [Math.sin(ry), Math.cos(ry)];
    roads.push([x + dx * o.d * 0.5, z + dz * o.d * 0.5, x * 0.25, z * 0.25]);
    jobs.push(() => m.in(x, land(x, z), z, () => {
      const q = M.house(m, o, rng);
      info.windows += q.lights.length; addLights(q.lights, WARM);
      if (q.smoke) smoke.push(xfPoint(m.m, q.smoke));
      if (guest === 'cat' && !info.guestAt) {
        const top = o.h + o.roof + 0.008, p = o.turn ? [0, top, o.d * 0.2] : [-o.w * 0.2, top, 0];
        m.in(...p, () => { M.guests.cat(m); info.guestAt = xfPoint(m.m, [0, 0.015, 0]); }, 0.5, 1.15);
      }
    }, ry));
  }
  if (kind === 'village') {
    const s = find(0.075, 0.25, 0.62, 200); if (s) { take(s[0], s[1], 0.075, 'well'); const a = rng.range(0, TAU); jobs.push(() => m.in(s[0], land(s[0], s[1]), s[1], () => M.sweepWell(m), a)); }
  }
  // the guest needs elbow room, so it moves in before the trees and lamps
  const ground = { fox: 0.03, deer: 0.032, bear: 0.044, snowman: 0.036, hedgehog: 0.022, dragon: 0.09, globe: 0.026 }[guest];
  if (ground) {
    const s = find(ground, 0.24, outer - 0.03, 900, 0.01, (x, z, a, d) => d > 0.34) || find(ground, 0.17, outer, 3000, 0.002);
    if (s) {
      const [x, z] = s, ry = Math.atan2(x, z) + rng.range(-0.8, 0.8);
      take(x, z, ground, 'guest'); pads.push({ x, z, r: ground, y: land(x, z) + (guest === 'dragon' ? 0.016 : 0.004) });
      const d = Math.hypot(x, z); for (const [k, r] of [[0.045, 0.04], [0.13, 0.05]]) { const o = d + ground + k; spots.push({ x: (x / d) * o, z: (z / d) * o, r, what: 'view' }); } // no pine right in front
      jobs.push(() => m.in(x, land(x, z) + (guest === 'dragon' ? 0.011 : 0.004), z, () => { M.guests[guest](m); info.guestAt = xfPoint(m.m, [0, ground * 0.7, 0]); if (guest === 'globe') lights.push({ x, y: land(x, z) + 0.05, z, i: 0.9, c: [0.5, 0.75, 1] }); }, ry, { hedgehog: 1.3, dragon: 1.4 }[guest] || 1.15));
    }
  }
  const nStall = kind === 'town' ? 5 : rng.int(1, 3);
  for (let i = 0; i < nStall; i++) {
    const s = find(0.036, 0.17, 0.27, 200, 0.004); if (!s) continue;
    const [x, z] = s, c = rng.pick(['#b3202c', '#2f6b4a', '#2f5d86', '#c98a2b']);
    take(x, z, 0.036, 'stall'); jobs.push(() => m.in(x, land(x, z), z, () => addLights([M.stall(m, c)], LAMP), Math.atan2(-x, -z)));
  }
  const nLamp = kind === 'town' ? 12 : 8;
  for (let i = 0; i < nLamp; i++) {
    const s = i < 5 ? find(0.011, 0.15, 0.22, 120, 0.004) : find(0.011, 0.3, outer, 120, 0.006); if (!s) continue;
    take(s[0], s[1], 0.011, 'lamp'); info.lamps++;
    jobs.push(() => m.in(s[0], land(s[0], s[1]), s[1], () => addLights([M.lamp(m)], LAMP)));
  }
  for (let i = 0; i < rng.int(4, 8); i++) {
    const s = find(0.01, 0.145, 0.3, 80, 0.003); if (!s) continue;
    const c = rng.pick(['#a5332b', '#2f5d86', '#c98a2b', '#4f7a63', '#6b3f7a']), h = rng.pick(['#e9e2d2', '#b3202c', '#2a3f66']), a = rng.range(0, TAU);
    take(s[0], s[1], 0.01, 'person'); jobs.push(() => m.in(s[0], land(s[0], s[1]), s[1], () => M.person(m, c, h), a));
  }
  const nTree = rng.int(...W.trees);
  for (let i = 0; i < nTree; i++) {
    const h = rng.range(0.1, kind === 'alpine' ? 0.21 : 0.17), r = h * 0.27;
    const s = find(r, 0.3, 0.8, 40, -0.012, (x, z, a, d) => rng.chance(smoothstep(0.25, 0.7, d) * 0.7 + 0.45 * Math.max(0, Math.cos(a - hillAt)))); if (!s) continue;
    const bare = rng.chance(W.bare), g = rng.pick(W.greens), a = rng.range(0, TAU);
    if (Math.hypot(s[0], land(s[0], s[1]) + h, s[1]) > 0.93) continue;
    take(s[0], s[1], r, 'pine'); info.trees++;
    jobs.push(() => m.in(s[0], land(s[0], s[1]) - 0.004, s[1], () => (bare ? M.leafless(m, h, rng) : M.pine(m, h, rng, g)), a));
  }
  if (kind !== 'town') for (let i = 0; i < 4; i++) {
    const s = find(0.045, 0.3, 0.7, 60, 0); if (!s) continue;
    const a = rng.range(0, TAU);
    take(s[0], s[1], 0.045, 'fence'); jobs.push(() => m.in(s[0], land(s[0], s[1]), s[1], () => m.at(-0.04, 0, 0) && M.fence(m, 0.08), a));
  }
  jobs.forEach((j) => j());

  // ---- ground, ice, rails -------------------------------------------------
  const RI = 64, SE = 160, white = [1, 1, 1];
  const gp = (i, s) => { const r = LAND * Math.pow(i / RI, 0.8), a = (s / SE) * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r; return [x, land(x, z), z]; };
  const gn = (p) => { const e = 0.008, x = land(p[0] + e, p[2]) - land(p[0] - e, p[2]), z = land(p[0], p[2] + e) - land(p[0], p[2] - e), l = Math.hypot(x, 2 * e, z); return [-x / l, (2 * e) / l, -z / l]; };
  const grid = [];
  for (let i = 0; i <= RI; i++) { grid.push([]); for (let s = 0; s < SE; s++) { const p = gp(i, s); grid[i].push([p, gn(p)]); } }
  for (let i = 0; i < RI; i++) for (let s = 0; s < SE; s++) {
    const t = (s + 1) % SE, a = grid[i][s], b = grid[i][t], c = grid[i + 1][t], d = grid[i + 1][s];
    if (i) { m.vert(...a, white, MAT.GROUND); m.vert(...b, white, MAT.GROUND); m.vert(...c, white, MAT.GROUND); }
    m.vert(...a, white, MAT.GROUND); m.vert(...c, white, MAT.GROUND); m.vert(...d, white, MAT.GROUND);
  }
  // a bank of snow against the glass, so that no edge shows from below
  for (let s = 0; s < SE; s++) {
    const at = (i, q) => { const [e] = grid[RI][q % SE]; if (!i) return e; const y = e[1] - 0.09 * i, r = Math.sqrt(Math.max(0, 0.958 ** 2 - y * y)), a = (q / SE) * TAU; return [Math.cos(a) * Math.min(r, 0.9), y, Math.sin(a) * Math.min(r, 0.9)]; };
    for (let i = 0; i < 4; i++) {
      const v = (p) => { const l = Math.hypot(...p); m.vert(p, [(p[0] / l) * 0.5, 0.85, (p[2] / l) * 0.5], white, MAT.GROUND); }, a = at(i, s), b = at(i, s + 1), c = at(i + 1, s + 1), d = at(i + 1, s);
      v(a); v(b); v(c); v(a); v(c); v(d);
    }
  }
  if (pond) {
    const c = Math.cos(pond.a), s = Math.sin(pond.a), pt = (t, k) => { const u = Math.cos(t) * pond.rx * k, v = Math.sin(t) * pond.rz * k; return [pond.x + u * c + v * s, pond.y, pond.z - u * s + v * c]; };
    // colour channels carry the pond's own coordinates for the ice pattern
    for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, b = ((i + 1) / 40) * TAU, k = 1.12, up = [0, 1, 0]; m.vert(pt(0, 0), up, [0.5, 0.5, 0], MAT.ICE); m.vert(pt(b, k), up, [0.5 + Math.cos(b) * 0.5 * k, 0.5 + Math.sin(b) * 0.5 * k, 0], MAT.ICE); m.vert(pt(a, k), up, [0.5 + Math.cos(a) * 0.5 * k, 0.5 + Math.sin(a) * 0.5 * k, 0], MAT.ICE); }
    if (sea) { const p = pt(2.2, 0.5); m.in(p[0], p[1], p[2], () => M.boat(m), 1.1 + pa, 1.25); }
    const n = sea ? 2 : rng.int(2, 4); info.skaters = n;
    for (let i = 0; i < n; i++) {
      const s2 = new Mesh(); M.person(s2, rng.pick(['#c4242d', '#2f5d86', '#e2a93c', '#4f7a63']), rng.pick(['#e9e2d2', '#b3202c', '#2a3f66']), true);
      const ph = rng.range(0, TAU), v = rng.range(0.35, 0.6) * rng.pick([-1, 1]), k = 0.35 + 0.17 * i, f = (t) => { const w = ph + t * v; return pt(w, k * (1 + 0.12 * Math.sin(w * 3 + ph))); };
      dyn.push({ mesh: s2.build(), pose(t) { const p = f(t), q = f(t + 0.02 / Math.abs(v)); return chain(translate(p[0], p[1] + 0.001, p[2]), rotY(Math.atan2(q[0] - p[0], q[2] - p[2])), rotZ(0.13 * Math.sin(t * 3 + ph) - 0.12 * Math.sign(v)), rotX(0.12), scale(1.1)); } });
    }
    if (guest === 'whale') info.guestAt = [pond.x, pond.y, pond.z];
  }
  if (hasTrain) {
    const y = FLOOR + 0.006;
    for (let i = 0; i < 150; i++) m.in(0, y, 0, () => m.box(TRACK, -0.002, 0, 0.034, 0.0035, 0.009, '#5a4434'), (i / 150) * TAU);
    for (const dr of [-0.011, 0.011]) m.push().at(0, y, 0).lathe([[TRACK + dr + 0.001, 0.0015], [TRACK + dr + 0.001, 0.0045], [TRACK + dr - 0.001, 0.0045], [TRACK + dr - 0.001, 0.0015]], 120, '#8f979f', MAT.METAL, false).pop();
    const col = rng.pick(['#8f1d25', '#1f5a3a', '#23446e']), cc = rng.pick(['#8f2b2b', '#2f5d4a', '#2f4f86', '#c98a2b']);
    for (let i = 0; i < 4; i++) {
      const t = new Mesh(); if (i) M.train.car(t, cc); else M.train.engine(t, col);
      dyn.push({ train: i, mesh: t.build(), pose(time) { const a = 1 - time * 0.16 + (i ? 0.088 + (i - 1) * 0.079 : 0); return chain(rotY(-a), translate(TRACK, y + 0.004, 0), rotY(0)); } });
    }
  }
  if (guest === 'sleigh' || guest === 'ufo') {
    const g = new Mesh(); M.guests[guest](g);
    const where = guest === 'sleigh'
      ? (t) => { const a = t * 0.22; return [Math.cos(a) * 0.6, 0.18 + 0.07 * Math.sin(a * 2 + 1), Math.sin(a) * 0.6]; }
      : (t) => { const a = t * 0.11; return [Math.cos(a) * 0.42 + 0.03 * Math.sin(t * 1.3), 0.1 + 0.03 * Math.sin(t * 0.9), Math.sin(a * 1.6) * 0.42]; };
    info.guestAt = where(0);
    dyn.push({ guest: true, mesh: g.build(), where, pose(t) { const p = where(t), q = where(t + 0.05); return guest === 'ufo' ? chain(translate(...p), rotY(t * 0.8), rotX(0.1 * Math.sin(t)), scale(1.4)) : chain(translate(...p), rotY(Math.atan2(q[0] - p[0], q[2] - p[2])), rotX(-(q[1] - p[1]) * 12), scale(1.05)); } });
  }
  if (clocks.length) for (const [k, len, w] of [['h', 0.0095, 0.0024], ['m', 0.0142, 0.0015]]) {
    for (const c of clocks) { const g = new Mesh(); g.box(0, -0.001, 0, w, len, 0.0008, '#1c1a20', MAT.BARE); dyn.push({ clock: k, mesh: g.build(), pose(t, now) { const min = now.getMinutes() + now.getSeconds() / 60, a = k === 'm' ? min / 60 : ((now.getHours() % 12) + min / 60) / 12; return chain(translate(c[0], c[1], c[2]), rotY(c[3]), translate(0, 0, k === 'm' ? 0.0012 : 0.0006), rotZ(-a * TAU)); } }); }
  }

  const mesh = m.build();
  const height = heightMap(mesh, MAP, FLOOR - 0.02);
  return { info, mesh, dyn, height, lights, smoke, spots, land, mood: moodColours(mood), site: bakeSite(height, roads), glow: bakeLight(height, lights) };
}

function moodColours(k) {
  const m = MOODS[k], c = (h) => [...rgb(h)];
  return { ...m, sky: m.sky.map(c), key: c(m.key[0]).map((v) => v * m.key[1]), amb: m.amb.map((h) => c(h).map((v) => v * m.amt)), room: m.room.map(c), bokeh: m.bokeh.map(c), table: c(m.table) };
}

/** RGBA per texel: surface height, height blurred twice (for ambient shade), road mask. */
function bakeSite(H, roads) {
  const n = MAP, out = new Float32Array(n * n * 4);
  const blur = (src, r) => {
    let a = src;
    for (let pass = 0; pass < 2; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const b = new Float32Array(n * n);
      for (let j = 0; j < n; j++) {
        let sum = 0;
        const at = (i) => { const k = i < 0 ? 0 : i >= n ? n - 1 : i; return dx ? a[k + n * j] : a[j + n * k]; };
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < n; i++) { b[dy ? j + n * i : i + n * j] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
      }
      a = b;
    }
    return a;
  };
  const b1 = blur(H, 2), b2 = blur(H, 7);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = i + n * j, x = ((i + 0.5) / n) * 2 - 1, z = ((j + 0.5) / n) * 2 - 1;
    let road = 1 - smoothstep(0.15, 0.2, Math.hypot(x, z));
    for (const [ax, az, bx, bz] of roads) {
      const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const w = 0.012 * Math.sin(t * 7 + ax * 20);
      road = Math.max(road, 1 - smoothstep(0.012, 0.024, Math.hypot(x - ax - dx * t + w * dz * 3, z - az - dz * t - w * dx * 3)));
    }
    out[c * 4] = H[c]; out[c * 4 + 1] = b1[c]; out[c * 4 + 2] = b2[c]; out[c * 4 + 3] = road;
  }
  return out;
}

/** Lamp and window light on the ground, with real shadows, baked once. */
function bakeLight(H, lights) {
  const n = MAP, out = new Float32Array(n * n * 4), px = n / 2;
  for (const l of lights) {
    const R = 0.17 + 0.09 * l.i, gx = (l.x + 1) * px - 0.5, gz = (l.z + 1) * px - 0.5, r = R * px;
    for (let j = Math.max(0, Math.ceil(gz - r)); j <= Math.min(n - 1, gz + r); j++)
      for (let i = Math.max(0, Math.ceil(gx - r)); i <= Math.min(n - 1, gx + r); i++) {
        const d = Math.hypot(i - gx, j - gz) / px; if (d > R) continue;
        const c = i + n * j, y = H[c] + 0.004;
        if (y > l.y + 0.03) continue;
        const steps = Math.min(24, Math.ceil(d * px)); let open = 1;
        for (let s = 2; s < steps - 1; s++) {
          const t = s / steps, q = Math.round(gx + (i - gx) * t) + n * Math.round(gz + (j - gz) * t);
          if (H[q] > l.y + (y - l.y) * t + 0.004) { open = 0; break; }
        }
        if (!open) continue;
        const f = (l.i * (1 - d / R) ** 2 * 0.34) / (1 + (d / 0.05) ** 2 + ((l.y - y) / 0.09) ** 2);
        out[c * 4] += f * l.c[0]; out[c * 4 + 1] += f * l.c[1]; out[c * 4 + 2] += f * l.c[2];
      }
  }
  return out;
}
