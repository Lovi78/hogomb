// The things that live in the globes. Each function draws into a Mesh at its
// current transform, standing on y = 0 and facing +z.
import { MAT, shade } from './mesh.js';
import { TAU } from './math.js';

const { WINDOW, GLOW, BULB, METAL, BARE } = MAT;
const WHITE = '#efe9dc', WOOD = '#5b3a26', DARK = '#2a2220', IRON = '#23262b';

function windowPane(m, x, y, z, w, h, rng, lit, frame = WHITE) {
  // on a wall that faces +z at depth z
  m.box(x, y - h * 0.08, z, w * 1.3, h * 1.16, 0.004, frame, BARE);
  const f = z + 0.0024, a = x - w / 2, b = x + w / 2;
  m.quad([a, y, f], [b, y, f], [b, y + h, f], [a, y + h, f], lit ? '#ffb04a' : '#1b2430', lit ? WINDOW + rng.next() * 0.98 : METAL);
  m.box(x, y, z + 0.002, w * 0.1, h, 0.003, frame, BARE);
  m.box(x, y + h * 0.52, z + 0.002, w, h * 0.08, 0.003, frame, BARE);
  m.box(x, y - h * 0.14, z + 0.003, w * 1.5, h * 0.09, 0.009, frame);
}

function door(m, x, z, w, h, col, wreath) {
  m.box(x, 0, z, w * 1.3, h * 1.1, 0.004, WHITE, BARE);
  m.box(x, 0, z + 0.001, w, h, 0.005, col, BARE);
  m.box(x, 0, z + 0.008, w * 1.6, 0.006, 0.02, '#8d8a85');
  if (wreath) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      m.in(x + Math.cos(a) * w * 0.24, h * 0.66 + Math.sin(a) * w * 0.24, z + 0.006, () => m.ball(0.0028, 0.0028, 0.002, i === 6 ? '#c2202b' : '#1f5a34', BARE, 5));
    }
  }
}

/**
 * House. o: {w, d, h, roof, wall, tiles, trim, timber, chimney, hip, floors}
 * Returns light positions and the chimney mouth in local coordinates.
 */
export function house(m, o, rng) {
  const { w, d, h, roof, wall, tiles } = o, over = 0.012, out = { lights: [], smoke: null };
  const hw = w / 2, hd = d / 2;
  m.box(0, -0.04, 0, w + 0.008, 0.05, d + 0.008, '#77716a');
  m.box(0, 0, 0, w, h, d, wall, BARE);
  // the ridge runs along x; gables face ±x, or ±z when o.turn is set
  const apex = h + roof;
  const G = o.turn ? (x, y, z) => [z, y, -x] : (x, y, z) => [x, y, z];
  const L = o.turn ? hd : hw, S = o.turn ? hw : hd;
  for (const s of [1, -1]) {
    const a = G(s * L, h, S * s), b = G(s * L, h, -S * s), c = G(s * L, apex - 0.004, 0);
    m.tri(a, b, c, o.gable || wall, BARE);
  }
  const drop = (over / S) * roof, t = 0.009;
  for (const s of [1, -1]) {
    const e = L + over, y0 = h - drop, z0 = (S + over) * s;
    const A = G(-e * s, y0, z0), B = G(e * s, y0, z0), C = G(e * s, apex, 0), D = G(-e * s, apex, 0);
    const up = (p) => [p[0], p[1] + t, p[2]];
    m.quad(up(A), up(B), up(C), up(D), tiles);
    m.quad(D, C, B, A, shade(tiles, 0.5), BARE);
    m.quad(A, B, up(B), up(A), o.trim || WHITE, BARE);
    m.quad(B, C, up(C), up(B), o.trim || WHITE, BARE);
    m.quad(D, A, up(A), up(D), o.trim || WHITE, BARE);
    const lift = (p) => [p[0], p[1] + t + 0.0005, p[2]];
    m.cap(lift(A), lift(B), lift(C), lift(D), 9, 5, rng.range(0, 6));
  }
  // windows
  const floors = o.floors || 1, fh = h / floors;
  const ww = Math.min(0.017, fh * 0.24), wh = Math.min(0.026, fh * 0.38);
  const wallRow = (len, depth, ry, hasDoor) => {
    m.push().ry(ry);
    const n = Math.max(1, Math.round(len / (hasDoor ? 0.042 : 0.05)));
    for (let f = 0; f < floors; f++)
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * len * 0.94, y = f * fh + fh * 0.36;
        if (hasDoor && f === 0 && i === (n >> 1)) {
          door(m, x, depth, 0.02, Math.min(0.05, fh * 0.72), rng.pick(['#7a1f1f', '#1f4a3a', '#2a3f66', '#5b3a26']), true);
          continue;
        }
        const lit = rng.chance(0.78);
        windowPane(m, x, y, depth, ww, wh, rng, lit, o.trim);
        if (o.shutters) for (const s of [-1, 1]) m.box(x + s * ww * 1.12, y - wh * 0.05, depth + 0.002, ww * 0.55, wh * 1.1, 0.003, o.shutters, BARE);
        if (lit) {
          const c = Math.cos(ry), s = Math.sin(ry), zz = depth + 0.022;
          out.lights.push([x * c + zz * s, y, -x * s + zz * c, 0.55]);
        }
      }
    m.pop();
  };
  wallRow(w, hd, 0, true);
  wallRow(w, hd, Math.PI, false);
  wallRow(d, hw, Math.PI / 2, false);
  wallRow(d, hw, -Math.PI / 2, false);
  if (roof > 0.05) for (const s of [1, -1]) { // attic light in the gables
    m.push().ry((o.turn ? 0 : Math.PI / 2) + (s < 0 ? Math.PI : 0));
    windowPane(m, 0, h + roof * 0.18, L, 0.012, 0.016, rng, rng.chance(0.6), o.trim);
    m.pop();
  }
  if (o.timber) {
    for (const s of [1, -1]) {
      m.box(0, h * 0.97, s * (hd + 0.001), w, 0.006, 0.004, WOOD, BARE);
      for (const x of [-hw, hw]) m.box(x * 0.985, 0, s * (hd + 0.001), 0.006, h, 0.004, WOOD, BARE);
      if (floors > 1) m.box(0, h / 2, s * (hd + 0.001), w, 0.006, 0.004, WOOD, BARE);
    }
  }
  // chimney
  const [cx, , cz] = G(L * 0.45, 0, S * 0.35), cy = h + roof * 0.65;
  m.box(cx, cy - 0.04, cz, 0.018, 0.04 + roof * 0.55, 0.018, '#8a4a38');
  m.box(cx, cy + roof * 0.55, cz, 0.023, 0.005, 0.023, '#6d6a66');
  if (rng.chance(0.75)) out.smoke = [cx, cy + roof * 0.55 + 0.012, cz];
  return out;
}

const spire = {
  // Hungarian baroque onion, Alpine needle, plain pyramid
  onion: [[0.036, 0], [0.037, 0.008], [0.028, 0.014], [0.024, 0.02], [0.033, 0.034], [0.036, 0.046], [0.03, 0.062], [0.016, 0.076], [0.009, 0.086], [0.009, 0.094], [0.013, 0.101], [0.011, 0.11], [0.003, 0.122], [0.0015, 0.14]],
  needle: [[0.044, 0], [0.034, 0.018], [0.024, 0.06], [0.011, 0.13], [0.001, 0.19]],
  pyramid: [[0.044, 0], [0.036, 0.012], [0.001, 0.12]],
};

export function church(m, o, rng) {
  const nave = house(m, { w: 0.11, d: 0.19, h: 0.085, roof: 0.075, wall: o.wall, tiles: o.tiles, turn: true, trim: o.trim, floors: 1 }, rng);
  const tz = 0.12, th = 0.2, tw = 0.066, out = { lights: nave.lights, smoke: null, clock: [] };
  m.box(0, -0.04, tz, tw + 0.01, 0.055, tw + 0.01, '#77716a');
  m.box(0, 0, tz, tw, th, tw, o.wall, BARE);
  for (const y of [0.1, 0.193]) m.box(0, y, tz, tw + 0.008, 0.007, tw + 0.008, o.trim);
  m.push().at(0, 0, tz);
  door(m, 0, tw / 2, 0.024, 0.05, '#4a2a1c', true);
  for (let i = 0; i < 4; i++) {
    m.push().ry((i * Math.PI) / 2);
    windowPane(m, 0, 0.115, tw / 2, 0.015, 0.025, rng, true, o.trim);
    if (i !== 2) out.clock.push([Math.sin((i * Math.PI) / 2) * (tw / 2 + 0.004), 0.169, tz + Math.cos((i * Math.PI) / 2) * (tw / 2 + 0.004), (i * Math.PI) / 2]);
    m.push().at(0, 0.169, tw / 2).rx(Math.PI / 2).cone(0.019, 0.019, 0.003, 20, o.trim, BARE).at(0, 0.0032, 0).lathe([[0.0165, 0], [0, 0.0001]], 20, '#ffdf9e', GLOW).pop();
    m.pop();
  }
  m.at(0, th, 0);
  m.lathe(spire[o.spire], o.spire === 'onion' ? 20 : 8, o.dome, o.spire === 'onion' ? METAL : 0, o.spire === 'onion');
  const top = spire[o.spire].at(-1)[1];
  m.box(0, top - 0.004, 0, 0.0025, 0.03, 0.0025, '#e8b54a', METAL).box(0, top + 0.014, 0, 0.013, 0.0025, 0.0025, '#e8b54a', METAL);
  m.pop();
  out.lights.push([0, 0.03, tz + 0.07, 1.2]);
  return out;
}

export function pine(m, h, rng, green, layers = 4) {
  const r = h * rng.range(0.27, 0.34), seg = 9;
  m.cone(h * 0.035, h * 0.025, h * 0.2, 5, '#4a3021');
  for (let i = 0; i < layers; i++) {
    const t = i / layers, y = h * (0.13 + 0.7 * t), rr = r * (1 - t * 0.78), hh = h * (0.42 - 0.1 * t);
    const col = shade(green, 0.72 + 0.4 * t + rng.range(-0.08, 0.08)), off = rng.range(0, 1);
    const ring = [];
    for (let s = 0; s < seg * 2; s++) {
      const a = ((s + off) / (seg * 2)) * TAU, k = s & 1 ? 0.74 : 1 + rng.range(-0.08, 0.1);
      ring.push([Math.cos(a) * rr * k, y - (s & 1 ? 0 : h * 0.03), Math.sin(a) * rr * k]);
    }
    const tip = [0, y + hh, 0], under = [0, y + hh * 0.18, 0];
    for (let s = 0; s < ring.length; s++) {
      const a = ring[s], b = ring[(s + 1) % ring.length];
      m.tri(b, a, tip, col);
      m.tri(a, b, under, shade(col, 0.45), BARE);
    }
  }
}

export function leafless(m, h, rng) {
  const branch = (a, dir, len, r, depth) => {
    const b = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
    m.rod(a, b, r, r * 0.65, '#54433a', 0, 5);
    if (!depth) return;
    for (let i = 0; i < 3; i++) {
      const t = rng.range(0, TAU), s = rng.range(0.45, 0.8);
      const d = [dir[0] * 0.6 + Math.cos(t) * s, Math.abs(dir[1]) * 0.7 + 0.25, dir[2] * 0.6 + Math.sin(t) * s], l = Math.hypot(...d);
      branch(b, d.map((v) => v / l), len * rng.range(0.55, 0.75), r * 0.62, depth - 1);
    }
  };
  branch([0, -0.01, 0], [0, 1, 0], h * 0.38, h * 0.045, 3);
}

/** The tree on the square. */
export function christmasTree(m, h, rng, bulbs) {
  const lights = [];
  pine(m, h, rng, '#1d5236', 6);
  const turns = 6.5, n = 74, r = h * 0.31;
  for (let i = 0; i < n; i++) {
    const t = i / n, y = h * (0.13 + 0.78 * t), a = t * turns * TAU, rr = r * (1 - t * 0.93) * 0.97;
    const c = bulbs[i % bulbs.length];
    m.in(Math.cos(a) * rr, y, Math.sin(a) * rr, () => m.ball(0.0042, 0.0042, 0.0042, c, BULB + ((i * 0.618) % 1) * 0.98, 5));
  }
  m.push().at(0, h * 1.02, 0);
  for (const ry of [0, Math.PI / 2]) {
    m.push().ry(ry);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + Math.PI / 2, p = (k, q) => [Math.cos(q) * k, Math.sin(q) * k, 0];
      for (const z of [0.004, -0.004]) {
        const A = p(0.021, a), B = p(0.0085, a + 0.628), C = p(0.0085, a - 0.628), O = [0, 0, z];
        if (z > 0) m.tri(O, A, B, '#ffd873', GLOW).tri(O, C, A, '#ffd873', GLOW); else m.tri(O, B, A, '#ffd873', GLOW).tri(O, A, C, '#ffd873', GLOW);
      }
    }
    m.pop();
  }
  m.pop();
  for (let i = 0; i < 9; i++) { // presents
    const a = rng.range(0, TAU), d = h * rng.range(0.26, 0.4), s = rng.range(0.011, 0.02), c = rng.pick(['#b3202c', '#1d5c8f', '#e2b13c', '#2f7a4b', '#efe9dc', '#7b3a86']);
    m.in(Math.cos(a) * d, -0.002, Math.sin(a) * d, () => {
      m.box(0, 0, 0, s, s * 0.8, s, c, BARE).box(0, 0, 0, s * 0.2, s * 0.83, s * 1.03, '#fff3d6', BARE).box(0, 0, 0, s * 1.03, s * 0.83, s * 0.2, '#fff3d6', BARE);
    }, rng.range(0, 3));
  }
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; lights.push([Math.cos(a) * r * 1.15, h * 0.2, Math.sin(a) * r * 1.15, 0.9]); }
  return lights;
}

export function lamp(m) {
  m.cone(0.006, 0.003, 0.012, 8, IRON, METAL).cone(0.0022, 0.0018, 0.078, 6, IRON, METAL);
  m.push().at(0, 0.078, 0).cone(0.004, 0.0075, 0.014, 6, '#ffd48a', GLOW).at(0, 0.014, 0).cone(0.0095, 0.001, 0.009, 6, IRON).pop();
  return [0, 0.085, 0, 1.5];
}

export function stall(m, stripe) {
  const w = 0.056, d = 0.036;
  m.box(0, 0, 0.012, w, 0.022, d * 0.4, WOOD, BARE).box(0, 0.022, 0.012, w * 1.06, 0.003, d * 0.5, '#8a5a38', BARE);
  for (const x of [-1, 1]) for (const z of [-1, 1]) m.box((x * w) / 2, 0, (z * d) / 2, 0.003, 0.05, 0.003, WOOD, BARE);
  for (let i = 0; i < 6; i++) {
    const a = -w * 0.58 + (i * w * 1.16) / 6, b = a + (w * 1.16) / 6;
    for (const s of [1, -1]) {
      const q = [[a, 0.048, s * d * 0.75], [b, 0.048, s * d * 0.75], [b, 0.066, 0], [a, 0.066, 0]];
      m.quad(...(s > 0 ? q : [q[1], q[0], q[3], q[2]]), i & 1 ? '#f3ecdf' : stripe);
      m.quad(...(s > 0 ? [q[3], q[2], q[1], q[0]] : [q[2], q[3], q[0], q[1]]), i & 1 ? '#b8b0a2' : shade(stripe, 0.6), BARE);
    }
  }
  for (let i = 0; i < 7; i++) m.in(-0.021 + i * 0.007, 0.027, 0.014, () => m.ball(0.003, 0.0028, 0.003, ['#d8452e', '#e7a62f', '#7a3d1e'][i % 3], BARE, 5));
  m.in(0, 0.044, 0.004, () => m.ball(0.0035, 0.0035, 0.0035, '#ffc36a', GLOW, 6));
  return [0, 0.04, 0.02, 1.1];
}

/** Gémeskút, the sweep well of the Hungarian plain. */
export function sweepWell(m) {
  m.lathe([[0.017, -0.02], [0.017, 0.017], [0.013, 0.017], [0.013, 0.004]], 10, '#8d8478', 0, false);
  m.rod([0.055, -0.01, 0], [0.055, 0.082, 0], 0.0035, 0.0028, WOOD).rod([0.112, 0.045, 0], [-0.004, 0.127, 0], 0.0032, 0.0018, WOOD);
  m.rod([-0.002, 0.126, 0], [-0.002, 0.03, 0], 0.0009, 0.0009, '#8a6a48', 0, 4).in(-0.002, 0.018, 0, () => m.cone(0.0045, 0.006, 0.012, 8, WOOD));
  m.in(0.11, 0.043, 0, () => m.ball(0.007, 0.006, 0.006, '#6d6a66', 0, 6));
}

export function lighthouse(m) {
  const r = (y) => 0.034 - y * 0.075;
  for (let i = 0; i < 6; i++) m.lathe([[r(i * 0.036), i * 0.036 - (i ? 0 : 0.03)], [r((i + 1) * 0.036), (i + 1) * 0.036]], 16, i & 1 ? '#f1ece2' : '#b3252d', BARE);
  m.at(0, 0.216, 0).cone(0.025, 0.025, 0.005, 14, IRON).at(0, 0.005, 0).cone(0.0125, 0.0125, 0.022, 10, '#ffe7a8', GLOW).at(0, 0.022, 0).cone(0.019, 0.001, 0.018, 12, '#8f1d25');
  return [0, 0.235, 0, 3];
}

export function fence(m, len) {
  const n = Math.round(len / 0.016);
  for (let i = 0; i <= n; i++) m.box(i * 0.016, -0.01, 0, 0.0035, 0.03, 0.0035, '#7d5f47');
  m.box((n * 0.016) / 2, 0.006, 0, n * 0.016, 0.003, 0.002, '#7d5f47').box((n * 0.016) / 2, 0.014, 0, n * 0.016, 0.003, 0.002, '#7d5f47');
}

export function person(m, coat, hat, skate) {
  if (skate) m.box(0, 0, 0, 0.0015, 0.002, 0.012, '#cfd6dd', METAL);
  m.box(-0.0028, 0.001, 0, 0.0035, 0.014, 0.004, '#2b2f3d', BARE).box(0.0028, 0.001, 0, 0.0035, 0.014, 0.004, '#2b2f3d', BARE);
  m.push().at(0, 0.012, 0).cone(0.0078, 0.0045, 0.018, 8, coat, BARE).pop();
  const a = skate ? 0.012 : 0.007;
  m.rod([0.004, 0.026, 0], [a, 0.02, 0.003], 0.0019, 0.0015, coat, BARE, 5).rod([-0.004, 0.026, 0], [-a, 0.02, 0.003], 0.0019, 0.0015, coat, BARE, 5);
  m.in(0, 0.029, 0, () => m.cone(0.0045, 0.0045, 0.003, 7, hat, BARE));
  m.in(0, 0.036, 0, () => m.ball(0.0048, 0.005, 0.0048, '#e6b592', BARE, 8));
  m.in(0, 0.038, 0, () => m.cone(0.0053, 0.003, 0.0055, 8, hat, BARE).in(0, 0.0065, 0, () => m.ball(0.0018, 0.0018, 0.0018, WHITE, BARE, 5)));
}

export const train = {
  engine(m, col) {
    m.box(0, 0.008, 0, 0.026, 0.005, 0.062, IRON, BARE);
    m.push().at(0, 0.022, -0.006).rx(Math.PI / 2).cone(0.0105, 0.0105, 0.036, 12, col, METAL).at(0, 0.036, 0).cone(0.0108, 0.009, 0.003, 12, '#d9a63e', METAL).pop();
    m.box(0, 0.013, -0.018, 0.026, 0.028, 0.022, col, BARE).box(0, 0.041, -0.018, 0.031, 0.003, 0.027, DARK);
    for (const s of [-1, 1]) m.push().at(0, 0, -0.018).ry((s * Math.PI) / 2).quad([-0.006, 0.026, 0.0135], [0.006, 0.026, 0.0135], [0.006, 0.037, 0.0135], [-0.006, 0.037, 0.0135], '#ffb04a', WINDOW).pop();
    m.in(0, 0.03, 0.02, () => m.cone(0.003, 0.0052, 0.016, 8, DARK, METAL)).in(0, 0.032, 0.006, () => m.ball(0.0045, 0.005, 0.0045, '#d9a63e', METAL, 8));
    m.in(0, 0.022, 0.034, () => m.ball(0.004, 0.004, 0.003, '#fff0c0', GLOW, 7));
    train.wheels(m, [-0.02, -0.004, 0.012, 0.024]);
  },
  car(m, col) {
    m.box(0, 0.008, 0, 0.026, 0.004, 0.054, IRON, BARE).box(0, 0.012, 0, 0.027, 0.024, 0.052, col, BARE).box(0, 0.036, 0, 0.03, 0.004, 0.056, '#e9e2d3');
    for (const s of [-1, 1]) {
      m.push().ry((s * Math.PI) / 2);
      for (const x of [-0.016, 0, 0.016]) m.quad([x - 0.0055, 0.021, 0.0139], [x + 0.0055, 0.021, 0.0139], [x + 0.0055, 0.031, 0.0139], [x - 0.0055, 0.031, 0.0139], '#ffb04a', WINDOW + 0.3);
      m.pop();
    }
    train.wheels(m, [-0.016, 0.016]);
  },
  wheels(m, zs) { for (const z of zs) for (const s of [-1, 1]) m.push().at(s * 0.011, 0.0065, z).rz(-Math.PI / 2 * s).cone(0.0062, 0.0062, 0.003, 9, '#7c2020', METAL).pop(); },
};

const legs = (m, xs, zs, h, r, c, y = h) => { for (const x of [-xs, xs]) for (const z of zs) m.rod([x, y, z], [x, 0, z], r, r * 0.7, c, BARE, 5); };
const eye = (m, x, y, z, r = 0.0012) => { for (const s of [-1, 1]) m.in(s * x, y, z, () => m.ball(r, r, r, '#0c0a0a', METAL, 5)); };

/** The hidden inhabitants. One lives in every globe. */
export const guests = {
  fox(m) {
    const c = '#d4611f';
    legs(m, 0.005, [-0.012, 0.012], 0.016, 0.0022, '#3a2018');
    m.in(0, 0.02, 0, () => m.ball(0.0085, 0.0085, 0.019, c, BARE)).in(0, 0.018, 0.012, () => m.ball(0.006, 0.0065, 0.008, '#f4ece0', BARE));
    m.in(0, 0.031, 0.021, () => { m.ball(0.0078, 0.0068, 0.008, c, BARE).in(0, -0.0015, 0.007, () => m.ball(0.0034, 0.003, 0.007, '#f4ece0', BARE)).in(0, 0, 0.0138, () => m.ball(0.0014, 0.0013, 0.0014, DARK, BARE, 5)); for (const s of [-1, 1]) m.in(s * 0.0045, 0.0045, -0.001, () => m.cone(0.0028, 0.0002, 0.0085, 5, c, BARE)); eye(m, 0.0035, 0.0018, 0.0062); });
    m.push().at(0, 0.021, -0.017).rx(-2.1).lathe([[0.002, 0], [0.007, 0.012], [0.0065, 0.02]], 8, c, BARE).lathe([[0.0065, 0.02], [0.0035, 0.028], [0, 0.032]], 8, '#f4ece0', BARE).pop();
  },
  deer(m) {
    const c = '#8a5a38';
    legs(m, 0.0055, [-0.015, 0.015], 0.032, 0.0023, '#6b4429');
    m.in(0, 0.038, 0, () => m.ball(0.0095, 0.0105, 0.023, c, BARE)).rod([0, 0.042, 0.016], [0, 0.066, 0.028], 0.0062, 0.0042, c, BARE, 8);
    m.in(0, 0.069, 0.034, () => { m.ball(0.0052, 0.0056, 0.0095, c, BARE).in(0, -0.0008, 0.0085, () => m.ball(0.0018, 0.0018, 0.0018, DARK, BARE, 5)); eye(m, 0.0045, 0.0015, 0.002); });
    for (const s of [-1, 1]) {
      m.rod([s * 0.003, 0.073, 0.031], [s * 0.012, 0.092, 0.026], 0.0012, 0.0009, '#d9c7a4', BARE, 4).rod([s * 0.012, 0.092, 0.026], [s * 0.01, 0.106, 0.03], 0.0009, 0.0004, '#d9c7a4', BARE, 4);
      m.rod([s * 0.0085, 0.085, 0.028], [s * 0.007, 0.094, 0.038], 0.0008, 0.0004, '#d9c7a4', BARE, 4).rod([s * 0.012, 0.092, 0.026], [s * 0.021, 0.1, 0.024], 0.0008, 0.0004, '#d9c7a4', BARE, 4);
      m.in(s * 0.0065, 0.074, 0.029, () => m.ball(0.0038, 0.0016, 0.002, c, BARE, 6));
    }
    m.in(0, 0.043, -0.023, () => m.ball(0.0025, 0.004, 0.002, WHITE, BARE, 6));
  },
  bear(m) { // fast asleep
    const c = '#6a4630';
    m.in(0, 0.013, 0, () => m.ball(0.027, 0.02, 0.032, c, BARE, 14)).in(0.004, 0.009, 0.033, () => { m.ball(0.0135, 0.0115, 0.0125, c, BARE, 12).in(0, -0.002, 0.011, () => m.ball(0.0058, 0.0048, 0.0058, '#b48a66', BARE)).in(0, 0, 0.0165, () => m.ball(0.0022, 0.0018, 0.0018, DARK, BARE, 6)); for (const s of [-1, 1]) m.in(s * 0.0095, 0.0085, -0.002, () => m.ball(0.0042, 0.0042, 0.0025, c, BARE, 8)); });
    for (const s of [-1, 1]) m.in(s * 0.019, 0.005, 0.026, () => m.ball(0.0072, 0.006, 0.014, shade(c, 0.85), BARE));
  },
  snowman(m) {
    const s = '#f5f8fc';
    m.in(0, 0.015, 0, () => m.ball(0.02, 0.018, 0.02, s, 0, 14)).in(0, 0.041, 0, () => m.ball(0.0145, 0.0135, 0.0145, s, 0, 12)).in(0, 0.061, 0, () => m.ball(0.0105, 0.01, 0.0105, s, 0, 12));
    m.rod([0, 0.061, 0.0095], [0, 0.0595, 0.022], 0.0021, 0.0002, '#e8752a', BARE);
    eye(m, 0.004, 0.0645, 0.0092, 0.0014);
    for (const y of [0.036, 0.042, 0.048]) m.in(0, y, 0.0142, () => m.ball(0.0014, 0.0014, 0.0014, DARK, BARE, 5));
    m.in(0, 0.051, 0, () => m.cone(0.0112, 0.0105, 0.004, 12, '#b3202c', BARE)).box(0.007, 0.036, 0.0118, 0.005, 0.016, 0.003, '#b3202c', BARE);
    m.in(0, 0.069, 0, () => m.cone(0.0135, 0.0135, 0.0015, 14, DARK).cone(0.0085, 0.0088, 0.014, 12, DARK).cone(0.0089, 0.0089, 0.004, 12, '#b3202c', BARE));
    for (const q of [-1, 1]) m.rod([q * 0.012, 0.044, 0], [q * 0.033, 0.056, 0.004], 0.0011, 0.0007, WOOD, BARE, 4).rod([q * 0.027, 0.0525, 0.003], [q * 0.031, 0.047, 0.006], 0.0007, 0.0004, WOOD, BARE, 4);
  },
  cat(m) {
    const c = '#1c1a20';
    m.push().lathe([[0.0075, 0], [0.008, 0.005], [0.0058, 0.014], [0.0036, 0.019]], 9, c, BARE).pop();
    m.in(0, 0.022, 0.002, () => { m.ball(0.0052, 0.0047, 0.0048, c, BARE); for (const s of [-1, 1]) { m.in(s * 0.003, 0.003, 0, () => m.cone(0.002, 0.0002, 0.005, 4, c, BARE)); m.in(s * 0.002, 0.0008, 0.0045, () => m.ball(0.0011, 0.0011, 0.0007, '#ffd94a', GLOW, 5)); } });
    let p = [0.004, 0.003, -0.006];
    for (let i = 1; i <= 7; i++) { const a = i * 0.42, q = [0.004 + Math.sin(a) * 0.009, 0.003 - i * 0.0004, -0.006 + (1 - Math.cos(a)) * 0.008]; m.rod(p, q, 0.0015, 0.0013, c, BARE, 5); p = q; }
  },
  hedgehog(m) {
    m.in(0, 0.007, 0, () => m.ball(0.0095, 0.0088, 0.012, '#5a4030', BARE)).in(0, 0.0052, 0.012, () => m.ball(0.0048, 0.0046, 0.0062, '#c79a72', BARE)).in(0, 0.0055, 0.0185, () => m.ball(0.0014, 0.0014, 0.0014, DARK, BARE, 5));
    eye(m, 0.003, 0.0078, 0.0152, 0.0009);
    for (let i = 0; i < 60; i++) {
      const y = 0.1 + 0.9 * ((i + 0.5) / 60), a = i * 2.39996, r = Math.sqrt(1 - y * y), d = [Math.cos(a) * r, y, Math.sin(a) * r];
      if (d[2] > 0.72) continue;
      m.rod([d[0] * 0.009, 0.007 + d[1] * 0.008, d[2] * 0.0115], [d[0] * 0.013, 0.007 + d[1] * 0.0125, d[2] * 0.0155 - 0.0015], 0.0009, 0.0002, i % 3 ? '#8f755d' : '#3b2a20', BARE, 3);
    }
    m.in(0, 0.0165, -0.001, () => m.ball(0.0042, 0.004, 0.0042, '#c4242d', METAL, 8)); // an apple for later
  },
  dragon(m) { // curled up asleep
    const c = '#2f7f6d', n = 26;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = 0.3 + t * 5.6, R = 0.043, r = 0.0135 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.78)) ** 0.7 * (t > 0.7 ? 1 - (t - 0.7) * 2.3 : 1);
      m.in(Math.cos(a) * R, r * 0.7, Math.sin(a) * R, () => { m.ball(r * 1.15, r, r * 1.15, shade(c, 0.85 + 0.25 * (i & 1)), BARE, 9); m.in(0, r * 0.85, 0, () => m.cone(r * 0.32, 0.0002, r * 0.75, 4, '#e8b54a', BARE)); });
    }
    const a = 0.12, x = Math.cos(a) * 0.043, z = Math.sin(a) * 0.043;
    m.in(x - 0.002, 0.0125, z - 0.014, () => {
      m.ball(0.0095, 0.0078, 0.0115, c, BARE, 10).in(0, -0.0022, -0.012, () => m.ball(0.0062, 0.0046, 0.0078, c, BARE, 9));
      for (const s of [-1, 1]) { m.rod([s * 0.0045, 0.005, 0.004], [s * 0.0085, 0.0145, 0.013], 0.0018, 0.0003, '#e8d9b0', BARE, 5); m.box(s * 0.0072, 0.0018, -0.0055, 0.002, 0.0009, 0.005, DARK, BARE); }
    });
    for (const s of [-1, 1]) m.push().at(-0.03, 0.018, -0.02 + s * 0.012).tri([0, 0, 0], [-0.03, 0.026, s * 0.012], [-0.02, 0.002, s * 0.034], shade(c, 1.25)).tri([0, 0, 0], [-0.02, 0.002, s * 0.034], [-0.03, 0.026, s * 0.012], shade(c, 0.8), BARE).pop();
  },
  globe(m) { // a snow globe in the snow globe
    m.lathe([[0.017, 0], [0.018, 0.003], [0.014, 0.008], [0.0135, 0.012]], 16, '#6d2b20', METAL);
    m.in(0, 0.027, 0, () => m.ball(0.0175, 0.0175, 0.0175, '#2c4f8f', GLOW, 16)).in(0, 0.0275, 0, () => m.lathe([[0.0178, -0.008], [0.0179, -0.004], [0.0176, -0.001]], 16, '#dfe9ff', GLOW)).in(0, 0.045, 0, () => m.ball(0.003, 0.0015, 0.003, '#ffffff', GLOW, 6));
  },
  sleigh(m) {
    const c = '#a81e2a', gold = '#e8b54a';
    m.box(0, 0.008, 0, 0.018, 0.011, 0.034, c, BARE).box(0, 0.019, -0.015, 0.018, 0.011, 0.004, c, BARE);
    for (const s of [-1, 1]) m.box(s * 0.008, 0.002, 0.002, 0.0016, 0.0016, 0.046, gold, METAL).rod([s * 0.008, 0.003, 0.025], [s * 0.008, 0.012, 0.031], 0.0009, 0.0008, gold, METAL, 4);
    m.in(0, 0.023, -0.01, () => m.ball(0.0085, 0.009, 0.0075, '#8a5a38', BARE, 8));
    m.in(0, 0.017, 0.004, () => { m.cone(0.0068, 0.0038, 0.013, 8, '#c4242d', BARE).in(0, 0.016, 0, () => m.ball(0.0042, 0.0043, 0.0042, '#e6b592', BARE, 7)).in(0, 0.0135, 0.0028, () => m.ball(0.0038, 0.0045, 0.0022, WHITE, BARE, 7)).in(0, 0.0185, 0, () => m.cone(0.0045, 0.0003, 0.0085, 7, '#c4242d', BARE)); });
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) m.in(s * 0.0065, 0.002, 0.05 + i * 0.026, () => {
      const d = '#7a4d30';
      m.in(0, 0.0125, 0, () => m.ball(0.0034, 0.0038, 0.0078, d, BARE, 7)).in(0, 0.021, 0.009, () => m.ball(0.0023, 0.0024, 0.004, d, BARE, 6)).rod([0, 0.0135, 0.0055], [0, 0.0205, 0.0085], 0.002, 0.0015, d, BARE, 5);
      for (const q of [-1, 1]) m.rod([q * 0.0016, 0.0105, 0.005], [q * 0.0016, 0.004, 0.0125], 0.0009, 0.0006, d, BARE, 4).rod([q * 0.0016, 0.0105, -0.005], [q * 0.0016, 0.004, -0.0125], 0.0009, 0.0006, d, BARE, 4).rod([q * 0.001, 0.023, 0.008], [q * 0.005, 0.031, 0.006], 0.0005, 0.0003, '#d9c7a4', BARE, 3);
      if (i === 2 && s === 1) m.in(0, 0.0205, 0.0132, () => m.ball(0.0016, 0.0016, 0.0016, '#ff3b2e', GLOW, 6));
    });
  },
  ufo(m) {
    m.lathe([[0, -0.006], [0.018, -0.006], [0.034, 0], [0.018, 0.0075], [0.011, 0.0095]], 24, '#9aa5b4', METAL).in(0, 0.009, 0, () => m.ball(0.0115, 0.0105, 0.0115, '#9fffd8', GLOW, 12));
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; m.in(Math.cos(a) * 0.0295, -0.0028, Math.sin(a) * 0.0295, () => m.ball(0.0022, 0.0022, 0.0022, i & 1 ? '#7dffb8' : '#ffd86b', BULB + (i / 10) * 0.98, 5)); }
  },
};

export function boat(m) {
  for (const s of [-1, 1]) m.quad(...(s > 0 ? [[0.0, 0.002, 0.03], [0.004, 0, -0.026], [0.012, 0.012, -0.028], [0.0, 0.015, 0.036]] : [[0, 0.015, 0.036], [-0.012, 0.012, -0.028], [-0.004, 0, -0.026], [0, 0.002, 0.03]]), '#2c5f86', BARE);
  m.quad([-0.0118, 0.0105, -0.0275], [0.0118, 0.0105, -0.0275], [0, 0.0125, 0.033], [0, 0.0125, 0.033], '#c9a77c').box(0, 0.01, -0.012, 0.012, 0.014, 0.014, WHITE);
  m.rod([0, 0.01, 0.006], [0, 0.062, 0.004], 0.0012, 0.0007, WOOD, BARE, 5);
}
