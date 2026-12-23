// The flakes. Every flake is always somewhere: resting (then it is part of the
// snow cover) or in the water. Nothing is created or destroyed, so the snow
// you see swirling is exactly the snow that is missing from the roofs.

export const COVER = 128;      // resolution of the snow-cover map over [-1, 1]²
const REST = 0, FLY = 1, WRITE = 2;
const GLASS = 0.945;

export class Snow {
  constructor(count) {
    this.count = count;
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'size', 'fall', 'phase', 'tx', 'ty', 'tz']) this[k] = new Float32Array(count);
    this.state = new Uint8Array(count);
    this.cover = new Float32Array(COVER * COVER);
    this.soft = new Float32Array(COVER * COVER); // what the eye sees: cover, blurred a little
    this.points = new Float32Array(count * 4); // x, y, z, signed size for the GPU
    this.flying = 0;
    this.writing = 0;
    this.tick = 0;
    this.seed = 12345;
    this.vel = new Float32Array(3);
    // average flakes per cell when everything has settled
    this.density = count / (Math.PI * 0.86 * 0.86 / ((2 / COVER) ** 2));
  }

  rand() { // cosmetic randomness; does not need to match between machines
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
    return (this.seed >>> 0) / 4294967296;
  }

  /** Lay everything down evenly on a new world. height is a size² map over [-1, 1]². */
  reset(height, size) {
    this.height = height;
    this.hs = size;
    this.cover.fill(0);
    this.flying = this.writing = 0;
    for (let i = 0; i < this.count; i++) {
      const r = 0.86 * Math.sqrt((i + this.rand()) / this.count), a = i * 2.399963229728653 + 0.012 * this.rand();
      this.x[i] = r * Math.cos(a); this.z[i] = r * Math.sin(a);
      this.y[i] = this.top(this.x[i], this.z[i]);
      this.vx[i] = this.vy[i] = this.vz[i] = 0;
      this.size[i] = 0.7 + 0.6 * this.rand() ** 2;
      this.fall[i] = 0.1 + 0.075 * this.rand();
      this.phase[i] = this.rand() * 6.283;
      this.state[i] = REST;
      this.splat(this.x[i], this.z[i], 1);
    }
  }

  top(x, z) {
    const s = this.hs;
    const i = Math.min(s - 1, Math.max(0, ((x + 1) * 0.5 * s) | 0)), k = Math.min(s - 1, Math.max(0, ((z + 1) * 0.5 * s) | 0));
    return this.height[i + s * k];
  }

  splat(x, z, sign) {
    const gx = (x + 1) * 0.5 * COVER - 0.5, gz = (z + 1) * 0.5 * COVER - 0.5;
    const i = Math.min(COVER - 2, Math.max(0, Math.floor(gx))), k = Math.min(COVER - 2, Math.max(0, Math.floor(gz)));
    const fx = Math.min(1, Math.max(0, gx - i)), fz = Math.min(1, Math.max(0, gz - k)), c = i + COVER * k, m = this.cover;
    m[c] += sign * (1 - fx) * (1 - fz); m[c + 1] += sign * fx * (1 - fz);
    m[c + COVER] += sign * (1 - fx) * fz; m[c + COVER + 1] += sign * fx * fz;
  }

  lift(i, vy = 0.05) {
    if (this.state[i] !== REST) return;
    this.splat(this.x[i], this.z[i], -1);
    this.state[i] = FLY;
    this.flying++;
    this.y[i] += 0.006;
    this.vx[i] = this.vz[i] = 0;
    this.vy[i] = vy;
  }

  /** Kick up a share of the resting snow, as a shake does. */
  stir(share, power) {
    for (let i = 0; i < this.count; i++)
      if (this.state[i] === REST && this.rand() < share) {
        this.lift(i, power * (0.3 + 1.5 * this.rand()));
        this.vx[i] = power * 0.8 * (this.rand() - 0.5);
        this.vz[i] = power * 0.8 * (this.rand() - 0.5);
      }
  }

  /**
   * Ask flakes to gather at target points (x, y, z triples in the viewer's
   * frame, turned into the globe's frame by the caller each step).
   */
  write(targets) {
    this.release();
    const want = targets.length / 3, step = 7919 % this.count || 1;
    let i = (this.rand() * this.count) | 0, got = 0;
    this.targets = targets;
    // flying flakes first, then borrow from the ground
    for (let pass = 0; pass < 2 && got < want; pass++)
      for (let q = 0; q < this.count && got < want; q++) {
        i = (i + step) % this.count;
        if (pass && this.state[i] === REST) this.lift(i, 0.2);
        if (this.state[i] !== FLY) continue;
        this.state[i] = WRITE;
        this.tx[i] = got++;
      }
    this.writing = got;
    return got;
  }

  release() {
    if (!this.writing) return;
    for (let i = 0; i < this.count; i++)
      if (this.state[i] === WRITE) { this.state[i] = FLY; this.vx[i] *= 0.2; this.vy[i] *= 0.2; this.vz[i] *= 0.2; }
    this.writing = 0;
    this.targets = null;
  }

  /**
   * @param g    gravity direction in the globe's frame (unit vector)
   * @param push inertial acceleration in the globe's frame
   * @param rot  row-major 3x3 turning viewer-frame targets into the globe's frame
   */
  step(dt, fluid, g, push, rot, time) {
    const { x, y, z, vx, vy, vz, state, fall, phase, vel, points, count, size, targets } = this;
    const upright = g[1] < -0.5, windy = fluid.speed > 0.03, drag = 1 - Math.exp(-dt * 7);
    const slice = this.tick++ & 3, load = 0.000022 * (24000 / count);
    let n = 0;
    for (let i = 0; i < count; i++) {
      if (state[i] === REST) {
        if ((i & 3) !== slice) continue;
        if (!upright) { if (this.rand() < 0.25) this.lift(i, 0); }
        else if (windy) {
          fluid.sample(x[i], y[i] + 0.05, z[i], vel);
          const s = vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2];
          if (s > 0.075 && this.rand() < s * 0.8) this.lift(i, 0.12);
        }
        continue;
      }
      if (state[i] === WRITE && targets) {
        const t = this.tx[i] * 3, a = targets[t], b = targets[t + 1], c = targets[t + 2];
        const wob = 0.0022, ph = phase[i] + time * 2.1;
        const qx = rot[0] * a + rot[1] * b + rot[2] * c + wob * Math.sin(ph);
        const qy = rot[3] * a + rot[4] * b + rot[5] * c + wob * Math.cos(ph * 1.3);
        const qz = rot[6] * a + rot[7] * b + rot[8] * c + wob * Math.sin(ph * 0.7);
        const k = 15 + 12 * ((phase[i] * 1.7) % 1), dmp = 2 * Math.sqrt(k) * 0.9;
        vx[i] += ((qx - x[i]) * k - vx[i] * dmp) * dt;
        vy[i] += ((qy - y[i]) * k - vy[i] * dmp) * dt;
        vz[i] += ((qz - z[i]) * k - vz[i] * dmp) * dt;
        x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
        points[n++] = x[i]; points[n++] = y[i]; points[n++] = z[i]; points[n++] = -(0.55 + 0.5 * size[i]);
        continue;
      }
      const cell = fluid.sample(x[i], y[i], z[i], vel);
      const f = fall[i], ph = phase[i] + time * (0.9 + f * 5), flutter = 0.022;
      const ux = vel[0] + g[0] * f + flutter * Math.sin(ph), uy = vel[1] + g[1] * f, uz = vel[2] + g[2] * f + flutter * Math.cos(ph * 1.27);
      vx[i] += (ux - vx[i]) * drag + push[0] * dt;
      vy[i] += (uy - vy[i]) * drag + push[1] * dt;
      vz[i] += (uz - vz[i]) * drag + push[2] * dt;
      // the snow is heavier than the water and drags it down in plumes
      if (windy) { fluid.u[cell] += g[0] * load; fluid.v[cell] += g[1] * load; fluid.w[cell] += g[2] * load; }
      const ox = x[i], oz = z[i];
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
      const r2 = x[i] * x[i] + y[i] * y[i] + z[i] * z[i];
      if (r2 > GLASS * GLASS) {
        const r = Math.sqrt(r2), s = GLASS / r, nx = x[i] / r, ny = y[i] / r, nz = z[i] / r;
        x[i] *= s; y[i] *= s; z[i] *= s;
        const vn = vx[i] * nx + vy[i] * ny + vz[i] * nz;
        if (vn > 0) { vx[i] -= vn * nx; vy[i] -= vn * ny; vz[i] -= vn * nz; }
      }
      const h = this.top(x[i], z[i]);
      if (y[i] < h + 0.004) {
        if (h - y[i] > 0.035) { // ran into a wall, not onto a roof
          x[i] = ox; z[i] = oz; vx[i] *= -0.2; vz[i] *= -0.2;
          const back = this.top(ox, oz);
          if (y[i] < back) y[i] = back + 0.004;
        } else {
          y[i] = h + 0.004;
          const s = vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2];
          if (upright && s < 0.05) {
            state[i] = REST; this.flying--;
            this.splat(x[i], z[i], 1);
            continue;
          }
          if (vy[i] < 0) vy[i] = 0;
        }
      }
      points[n++] = x[i]; points[n++] = y[i]; points[n++] = z[i]; points[n++] = size[i];
    }
    this.drawn = n / 4;
  }

  /** Snow slumps: smooth the cover map for display. The books stay exact. */
  smooth() {
    const { cover: a, soft: b } = this, n = COVER, t = (this.tmp ||= new Float32Array(n * n));
    for (let j = 0; j < n; j++) for (let i = 2; i < n - 2; i++) { const c = i + n * j; t[c] = (a[c - 2] + a[c + 2] + 4 * (a[c - 1] + a[c + 1]) + 6 * a[c]) / 16; }
    for (let j = 2; j < n - 2; j++) for (let i = 0; i < n; i++) { const c = i + n * j; b[c] = (t[c - 2 * n] + t[c + 2 * n] + 4 * (t[c - n] + t[c + n]) + 6 * t[c]) / 16; }
    return b;
  }

  /** Quiet snowfall: take a resting flake and let it start again from the top. */
  drizzle(n) {
    for (let q = 0; q < n; q++) {
      const i = (this.rand() * this.count) | 0;
      if (this.state[i] !== REST) continue;
      this.lift(i, 0);
      const a = this.rand() * 6.283, r = 0.6 * Math.sqrt(this.rand());
      this.x[i] = r * Math.cos(a); this.z[i] = r * Math.sin(a);
      this.y[i] = Math.sqrt(0.9 * 0.9 - r * r) * (0.92 + 0.08 * this.rand());
    }
  }

  get resting() { return this.count - this.flying; }
}
