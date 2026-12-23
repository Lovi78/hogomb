// Deterministic randomness. The same name must grow the same globe on every
// machine, so everything starts from integer hashing, never Math.random().

/** "  ANNA  mária " and "Anna Mária" are the same person. */
export function normalizeName(name) {
  return String(name).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Four 32-bit hashes of a string (xmur3-style, seeded four ways). */
export function hash4(str) {
  const out = [];
  for (let s = 0; s < 4; s++) {
    let h = (1779033703 ^ str.length) + s * 0x9e3779b1;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    out.push((h ^ (h >>> 16)) >>> 0);
  }
  return out;
}

/** sfc32. Returns an object with the few helpers the generators need. */
export function makeRng(seed) {
  let [a, b, c, d] = hash4(seed);
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor((hi - lo + 1) * next()),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    weighted(pairs) {
      let sum = 0;
      for (const [, w] of pairs) sum += w;
      let r = next() * sum;
      for (const [v, w] of pairs) if ((r -= w) < 0) return v;
      return pairs[pairs.length - 1][0];
    },
  };
}

/** Smooth 2D value noise in [-1, 1] on an integer lattice. */
export function makeNoise2(seed) {
  const [s] = hash4(seed);
  const lattice = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + s;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let u = x - xi, v = y - yi;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = lattice(xi, yi), b = lattice(xi + 1, yi);
    const c = lattice(xi, yi + 1), d = lattice(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
