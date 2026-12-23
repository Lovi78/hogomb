// A tiny modelling kit. Everything in the globe is built from these calls.
import { ident, mul, translate, scale, rotX, rotY, rotZ, norm, cross, sub, TAU } from './math.js';

// What the fragment shader does with a surface. The fraction carries a phase
// (0..0.99) so that windows and bulbs do not all flicker together.
export const MAT = { SOLID: 0, WINDOW: 1, CAP: 2, GROUND: 3, ICE: 4, BULB: 5, METAL: 6, GLOW: 7, BARE: 8 };
export const STRIDE = 10; // position 3, normal 3, linear colour 3, material 1

const cache = new Map();
export function rgb(c) {
  if (Array.isArray(c)) return c;
  let v = cache.get(c);
  if (!v) {
    const n = parseInt(c.slice(1), 16);
    v = [n >> 16, (n >> 8) & 255, n & 255].map((b) => { b /= 255; return b <= 0.04045 ? b / 12.92 : ((b + 0.055) / 1.055) ** 2.4; });
    cache.set(c, v);
  }
  return v;
}
export const shade = (c, k) => rgb(c).map((v) => v * k);

export class Mesh {
  constructor() { this.data = []; this.m = ident(); this.stack = []; }
  get count() { return this.data.length / STRIDE; }
  build() { return new Float32Array(this.data); }

  push() { this.stack.push(this.m); return this; }
  pop() { this.m = this.stack.pop(); return this; }
  at(x, y, z) { this.m = mul(this.m, translate(x, y, z)); return this; }
  rx(a) { this.m = mul(this.m, rotX(a)); return this; }
  ry(a) { this.m = mul(this.m, rotY(a)); return this; }
  rz(a) { this.m = mul(this.m, rotZ(a)); return this; }
  sc(x, y, z) { this.m = mul(this.m, scale(x, y, z)); return this; }
  /** Run fn with a temporary transform. */
  in(x, y, z, fn, ry = 0, s = 1) {
    this.push().at(x, y, z);
    if (ry) this.ry(ry);
    if (s !== 1) this.sc(s);
    fn(this);
    return this.pop();
  }

  vert(p, n, c, mat) {
    const m = this.m;
    // normals via the inverse transpose; our matrices are rotation × axis scale
    const l0 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2], l1 = m[4] * m[4] + m[5] * m[5] + m[6] * m[6], l2 = m[8] * m[8] + m[9] * m[9] + m[10] * m[10];
    const a = n[0] / l0, b = n[1] / l1, d = n[2] / l2;
    let nx = m[0] * a + m[4] * b + m[8] * d, ny = m[1] * a + m[5] * b + m[9] * d, nz = m[2] * a + m[6] * b + m[10] * d;
    const l = Math.hypot(nx, ny, nz) || 1;
    this.data.push(
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
      nx / l, ny / l, nz / l, c[0], c[1], c[2], mat);
  }
  tri(a, b, c, col, mat = 0, na, nb, nc) {
    col = rgb(col);
    if (!na) na = nb = nc = norm(cross(sub(b, a), sub(c, a)));
    this.vert(a, na, col, mat); this.vert(b, nb, col, mat); this.vert(c, nc, col, mat);
    return this;
  }
  /** Counter-clockwise seen from outside. */
  quad(a, b, c, d, col, mat = 0) { return this.tri(a, b, c, col, mat).tri(a, c, d, col, mat); }

  /** Box by centre-bottom and size. */
  box(x, y, z, w, h, d, col, mat = 0) {
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y + h;
    this.quad([a, y, f], [b, y, f], [b, t, f], [a, t, f], col, mat);
    this.quad([b, y, e], [a, y, e], [a, t, e], [b, t, e], col, mat);
    this.quad([b, y, f], [b, y, e], [b, t, e], [b, t, f], col, mat);
    this.quad([a, y, e], [a, y, f], [a, t, f], [a, t, e], col, mat);
    this.quad([a, t, f], [b, t, f], [b, t, e], [a, t, e], col, mat);
    this.quad([a, y, e], [b, y, e], [b, y, f], [a, y, f], col, mat);
    return this;
  }

  /** Surface of revolution. profile: [[radius, y], ...] from bottom to top. */
  lathe(profile, seg, col, mat = 0, smooth = true) {
    col = rgb(col);
    const nr = profile.map((p, i) => {
      const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
      const l = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    });
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * TAU, a1 = ((s + 1) / seg) * TAU, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      for (let i = 0; i + 1 < profile.length; i++) {
        const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
        const A = [r0 * c0, y0, r0 * s0], B = [r0 * c1, y0, r0 * s1], C = [r1 * c1, y1, r1 * s1], D = [r1 * c0, y1, r1 * s0];
        if (smooth) {
          const [n0, m0] = nr[i], [n1, m1] = nr[i + 1];
          const nA = [n0 * c0, m0, n0 * s0], nB = [n0 * c1, m0, n0 * s1], nC = [n1 * c1, m1, n1 * s1], nD = [n1 * c0, m1, n1 * s0];
          if (r0 > 1e-6) this.tri(A, C, B, col, mat, nA, nC, nB);
          if (r1 > 1e-6) this.tri(A, D, C, col, mat, nA, nD, nC);
        } else {
          if (r0 > 1e-6) this.tri(A, C, B, col, mat);
          if (r1 > 1e-6) this.tri(A, D, C, col, mat);
        }
      }
    }
    return this;
  }
  cone(r0, r1, h, seg, col, mat = 0, smooth = true) {
    const pr = [[r0, 0], [r1, h]];
    this.lathe(pr, seg, col, mat, smooth);
    if (r1 > 1e-4) this.lathe([[r1, h], [0, h]], seg, col, mat, false);
    return this;
  }
  ball(rx, ry, rz, col, mat = 0, seg = 10) {
    const pr = [];
    const n = Math.max(4, Math.round(seg * 0.6));
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; pr.push([Math.max(0, Math.cos(a)), Math.sin(a)]); }
    this.push().sc(rx, ry, rz).lathe(pr, seg, col, mat).pop();
    return this;
  }
  /** Tapered rod between two points. */
  rod(a, b, r0, r1, col, mat = 0, seg = 6) {
    const d = sub(b, a), l = Math.hypot(...d), y = norm(d);
    const x = norm(cross(Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], y)), z = cross(x, y);
    this.push();
    this.m = mul(this.m, new Float32Array([...x, 0, ...y, 0, ...z, 0, ...a, 1]));
    this.cone(r0, r1, l, seg, col, mat);
    return this.pop();
  }

  /**
   * Pillow of snow on a sloped rectangle. The colour's red channel holds how
   * thick the pillow may grow; the vertex shader inflates it from the live
   * snow-cover map.
   */
  cap(a, b, c, d, nu = 8, nv = 5, wobble = 0) {
    const P = (u, v) => [0, 1, 2].map((i) => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v);
    const T = (u, v) => {
      const e = Math.min(1, Math.min(u, 1 - u) * nu * 0.8) * Math.min(1, Math.min(v + 0.0, 1 - v * 0.75) * nv * 0.8);
      return Math.sqrt(Math.max(0, e)) * (0.85 + 0.15 * Math.sin(u * 9 + wobble) * Math.cos(v * 5 + wobble * 2));
    };
    const N = (u, v) => {
      const e = 0.04, h = 0.016;
      const q = (uu, vv) => { const p = P(uu, vv); p[1] += T(Math.min(1, Math.max(0, uu)), Math.min(1, Math.max(0, vv))) * h; return p; };
      return norm(cross(sub(q(u + e, v), q(u - e, v)), sub(q(u, v + e), q(u, v - e))));
    };
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([s, t]) => [s / nu, t / nv]);
        const v = (k) => { const [s, t] = q[k]; this.vert(P(s, t), N(s, t), [T(s, t), 0, 0], MAT.CAP); };
        v(0); v(1); v(2); v(0); v(2); v(3);
      }
    return this;
  }
}

/** Rasterise triangles from above into a max-height map over [-1, 1]². */
export function heightMap(data, size, floor) {
  const H = new Float32Array(size * size).fill(floor);
  const g = (v) => (v + 1) * 0.5 * size - 0.5;
  for (let t = 0; t < data.length; t += STRIDE * 3) {
    const o = STRIDE;
    const ax = g(data[t]), ay = data[t + 1], az = g(data[t + 2]);
    const bx = g(data[t + o]), by = data[t + o + 1], bz = g(data[t + o + 2]);
    const cx = g(data[t + 2 * o]), cy = data[t + 2 * o + 1], cz = g(data[t + 2 * o + 2]);
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-7) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(size - 1, Math.floor(Math.max(ax, bx, cx)));
    const z0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))), z1 = Math.min(size - 1, Math.floor(Math.max(az, bz, cz)));
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, w = 1 - u - v;
        if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const y = u * ay + v * by + w * cy, i = x + size * z;
        if (y > H[i]) H[i] = y;
      }
  }
  return H;
}
