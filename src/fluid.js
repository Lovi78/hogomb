// The water. A small Navier-Stokes solver (Stam's "stable fluids") on a cubic
// grid with a spherical container and a floor.
//
// The grid turns together with the globe. Twisting the globe therefore shows up
// as an Euler force: the glass moves, the water stays behind, and the walls
// slowly drag it along. Sliding the globe without turning it stirs nothing,
// because uniform acceleration of a closed, incompressible fluid is cancelled
// exactly by pressure. That is why real people twist a snow globe.

export class Fluid {
  constructor(n = 24, floorY = -0.42, radius = 0.96) {
    this.n = n;
    this.h = 2 / n;
    const len = n * n * n;
    for (const k of ['u', 'v', 'w', 'u0', 'v0', 'w0', 'p', 'div']) this[k] = new Float32Array(len);
    this.open = new Uint8Array(len);
    this.wall = new Float32Array(len); // 1 deep inside, 0 at the glass
    this.cells = [];
    for (let k = 1; k < n - 1; k++)
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const x = this.at(i), y = this.at(j), z = this.at(k);
          const r = Math.hypot(x, y, z);
          if (r > radius || y < floorY) continue;
          const c = i + n * (j + n * k);
          this.open[c] = 1;
          this.wall[c] = Math.min(1, Math.min(radius - r, y - floorY) / (2.5 * this.h));
          this.cells.push(c);
        }
    this.cells = Int32Array.from(this.cells);
    this.speed = 0; // rms, updated every step
  }
  at(i) { return (i + 0.5) * this.h - 1; }
  pos(c) { const n = this.n; return [this.at(c % n), this.at(((c / n) | 0) % n), this.at((c / (n * n)) | 0)]; }

  calm() { this.u.fill(0); this.v.fill(0); this.w.fill(0); this.p.fill(0); this.speed = 0; }

  /** The container's angular velocity changed by (x, y, z), in its own frame. */
  twist(x, y, z) {
    if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-6) return;
    const n = this.n;
    for (const c of this.cells) {
      const px = this.at(c % n), py = this.at(((c / n) | 0) % n), pz = this.at((c / (n * n)) | 0);
      this.u[c] -= y * pz - z * py;
      this.v[c] -= z * px - x * pz;
      this.w[c] -= x * py - y * px;
    }
    this.speed = Math.max(this.speed, 0.02);
  }

  /** A soft-edged whirl around an axis through (cx, cy, cz). */
  vortex(cx, cy, cz, ax, ay, az, strength, radius) {
    const n = this.n, k = 1 / (radius * radius);
    for (const c of this.cells) {
      const x = this.at(c % n) - cx, y = this.at(((c / n) | 0) % n) - cy, z = this.at((c / (n * n)) | 0) - cz;
      const f = strength * Math.exp(-(x * x + y * y + z * z) * k) / radius;
      if (f < 1e-4 && f > -1e-4) continue;
      this.u[c] += f * (ay * z - az * y);
      this.v[c] += f * (az * x - ax * z);
      this.w[c] += f * (ax * y - ay * x);
    }
    this.speed = Math.max(this.speed, 0.02);
  }

  step(dt, viscosity = 0.32, iterations = 10) {
    if (this.speed < 1e-3) return;
    const { n, u, v, w, u0, v0, w0, cells, wall } = this;
    u0.set(u); v0.set(v); w0.set(w);
    const s = dt / this.h, nn = n * n, hi = n - 1.001;
    let e = 0;
    for (let q = 0; q < cells.length; q++) {
      const c = cells[q], i = c % n, j = ((c / n) | 0) % n, k = (c / nn) | 0;
      let x = i - s * u0[c], y = j - s * v0[c], z = k - s * w0[c];
      x = x < 0 ? 0 : x > hi ? hi : x; y = y < 0 ? 0 : y > hi ? hi : y; z = z < 0 ? 0 : z > hi ? hi : z;
      const xi = x | 0, yi = y | 0, zi = z | 0, fx = x - xi, fy = y - yi, fz = z - zi;
      const a = xi + n * (yi + n * zi), gx = 1 - fx, gy = 1 - fy, gz = 1 - fz;
      const w000 = gx * gy * gz, w100 = fx * gy * gz, w010 = gx * fy * gz, w110 = fx * fy * gz;
      const w001 = gx * gy * fz, w101 = fx * gy * fz, w011 = gx * fy * fz, w111 = fx * fy * fz;
      const damp = Math.exp(-dt * (viscosity + (1 - wall[c]) * 1.3));
      const b = a + n, d = a + nn, f = d + n;
      u[c] = damp * (u0[a] * w000 + u0[a + 1] * w100 + u0[b] * w010 + u0[b + 1] * w110 + u0[d] * w001 + u0[d + 1] * w101 + u0[f] * w011 + u0[f + 1] * w111);
      v[c] = damp * (v0[a] * w000 + v0[a + 1] * w100 + v0[b] * w010 + v0[b + 1] * w110 + v0[d] * w001 + v0[d + 1] * w101 + v0[f] * w011 + v0[f + 1] * w111);
      w[c] = damp * (w0[a] * w000 + w0[a + 1] * w100 + w0[b] * w010 + w0[b + 1] * w110 + w0[d] * w001 + w0[d + 1] * w101 + w0[f] * w011 + w0[f + 1] * w111);
    }
    this.project(iterations);
    for (let q = 0; q < cells.length; q++) { const c = cells[q]; e += u[c] * u[c] + v[c] * v[c] + w[c] * w[c]; }
    this.speed = Math.sqrt(e / cells.length);
  }

  /** Net flow out of each cell, through its six faces. Nothing crosses glass. */
  divergence() {
    const { n, u, v, w, div, open, cells } = this, nn = n * n;
    let sum = 0;
    for (let q = 0; q < cells.length; q++) {
      const c = cells[q], a = u[c], b = v[c], d = w[c];
      const f = 0.5 * ((open[c + 1] ? a + u[c + 1] : 0) - (open[c - 1] ? a + u[c - 1] : 0)
        + (open[c + n] ? b + v[c + n] : 0) - (open[c - n] ? b + v[c - n] : 0)
        + (open[c + nn] ? d + w[c + nn] : 0) - (open[c - nn] ? d + w[c - nn] : 0));
      div[c] = f; sum += f * f;
    }
    return Math.sqrt(sum / cells.length);
  }

  /** Find the pressure that cancels the divergence, and push with it. */
  project(iterations) {
    const { n, u, v, w, p, div, open, cells } = this, nn = n * n;
    this.divergence();
    for (let it = 0; it < iterations; it++)
      for (let q = 0; q < cells.length; q++) {
        const c = cells[q]; let sum = -div[c], k = 0;
        if (open[c + 1]) { sum += p[c + 1]; k++; } if (open[c - 1]) { sum += p[c - 1]; k++; }
        if (open[c + n]) { sum += p[c + n]; k++; } if (open[c - n]) { sum += p[c - n]; k++; }
        if (open[c + nn]) { sum += p[c + nn]; k++; } if (open[c - nn]) { sum += p[c - nn]; k++; }
        if (k) p[c] += 1.6 * (sum / k - p[c]);
      }
    for (let q = 0; q < cells.length; q++) {
      const c = cells[q], pc = p[c]; // at a wall the push is whatever stops the flow
      u[c] -= 0.5 * ((open[c + 1] ? p[c + 1] - pc : u[c]) + (open[c - 1] ? pc - p[c - 1] : u[c]));
      v[c] -= 0.5 * ((open[c + n] ? p[c + n] - pc : v[c]) + (open[c - n] ? pc - p[c - n] : v[c]));
      w[c] -= 0.5 * ((open[c + nn] ? p[c + nn] - pc : w[c]) + (open[c - nn] ? pc - p[c - nn] : w[c]));
    }
  }

  /** Trilinear velocity at a point, written to out[0..2]. Returns the cell. */
  sample(px, py, pz, out) {
    const { n, u, v, w } = this, inv = n / 2, hi = n - 1.001;
    let x = (px + 1) * inv - 0.5, y = (py + 1) * inv - 0.5, z = (pz + 1) * inv - 0.5;
    x = x < 0 ? 0 : x > hi ? hi : x; y = y < 0 ? 0 : y > hi ? hi : y; z = z < 0 ? 0 : z > hi ? hi : z;
    const xi = x | 0, yi = y | 0, zi = z | 0, fx = x - xi, fy = y - yi, fz = z - zi;
    const a = xi + n * (yi + n * zi), b = a + n, d = a + n * n, f = d + n;
    const gx = 1 - fx, gy = 1 - fy, gz = 1 - fz;
    const w000 = gx * gy * gz, w100 = fx * gy * gz, w010 = gx * fy * gz, w110 = fx * fy * gz;
    const w001 = gx * gy * fz, w101 = fx * gy * fz, w011 = gx * fy * fz, w111 = fx * fy * fz;
    out[0] = u[a] * w000 + u[a + 1] * w100 + u[b] * w010 + u[b + 1] * w110 + u[d] * w001 + u[d + 1] * w101 + u[f] * w011 + u[f + 1] * w111;
    out[1] = v[a] * w000 + v[a + 1] * w100 + v[b] * w010 + v[b + 1] * w110 + v[d] * w001 + v[d + 1] * w101 + v[f] * w011 + v[f + 1] * w111;
    out[2] = w[a] * w000 + w[a + 1] * w100 + w[b] * w010 + w[b + 1] * w110 + w[d] * w001 + w[d + 1] * w101 + w[f] * w011 + w[f + 1] * w111;
    return a;
  }
}
