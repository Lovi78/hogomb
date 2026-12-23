import test from 'node:test';
import assert from 'node:assert/strict';
import { Fluid } from '../src/fluid.js';
import { Snow } from '../src/snow.js';
import { growWorld, FLOOR } from '../src/world.js';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], still = [0, 0, 0], down = [0, -1, 0];
const world = growWorld('Anna');
const fresh = (n = 6000) => { const s = new Snow(n); s.reset(world.height, Math.sqrt(world.height.length)); return s; };
const covered = (s) => s.cover.reduce((a, b) => a + b, 0);
const run = (s, f, sec, g = down) => { for (let i = 0; i < sec * 60; i++) { f.step(1 / 60); s.step(1 / 60, f, g, still, I, i / 60); } };
const storm = (s, f) => { for (let i = 0; i < 6; i++) f.vortex(0.3 * Math.cos(i), 0, 0.3 * Math.sin(i), Math.sin(i), 0.4, Math.cos(i), i & 1 ? 1.6 : -1.6, 0.35); s.stir(0.8, 1); };

test('projection makes the water incompressible', () => {
  const f = new Fluid(20, FLOOR); f.vortex(0.2, 0, 0, 0, 1, 0, 1, 0.3);
  for (const c of f.cells) { const [x, y] = f.pos(c); f.u[c] += Math.sin(5 * x); f.v[c] += Math.cos(4 * y); } // squeeze it
  const before = f.divergence(); f.project(80);
  assert.ok(f.divergence() < before * 0.35, `${f.divergence()} of ${before}`);
});
test('sliding the globe stirs nothing, twisting it does', () => {
  const f = new Fluid(20, FLOOR), rms = () => Math.sqrt(f.cells.reduce((e, c) => e + f.u[c] ** 2 + f.v[c] ** 2 + f.w[c] ** 2, 0) / f.cells.length);
  for (const c of f.cells) f.u[c] = 1; // the glass jumped sideways
  f.project(400); const slid = rms();
  f.calm(); f.twist(0, 2, 0); const free = rms(); f.project(400); const twisted = rms();
  assert.ok(slid < 0.25, `slide left ${slid}`); assert.ok(twisted > 0.85 * free, `twist kept ${twisted} of ${free}`);
});
test('water comes to rest', () => { const f = new Fluid(20, FLOOR); f.twist(0, 2, 0); for (let i = 0; i < 1500; i++) f.step(1 / 60); assert.ok(f.speed < 0.01, String(f.speed)); });
test('not one flake is lost in a storm', () => {
  const s = fresh(), f = new Fluid(24, FLOOR);
  assert.ok(Math.abs(covered(s) - 6000) < 1);
  storm(s, f); run(s, f, 1);
  assert.ok(s.flying > 2000, `only ${s.flying} in the air`);
  for (let i = 0; i < 12; i++) {
    run(s, f, 1);
    assert.equal(s.state.filter((q) => q === 0).length, s.resting);
    assert.ok(Math.abs(covered(s) - s.resting) < 3, `${covered(s)} on the ground, ${s.resting} at rest`);
  }
  for (let i = 0; i < s.count; i++) { const r = Math.hypot(s.x[i], s.y[i], s.z[i]); assert.ok(r < 0.97, `flake at ${r}`); }
  assert.ok(s.resting > 5400, `${s.resting} settled`);
});
test('upside down, the snow gathers in the dome', () => {
  const s = fresh(2000), f = new Fluid(24, FLOOR); run(s, f, 14, [0, 1, 0]);
  let high = 0; for (let i = 0; i < s.count; i++) if (s.state[i] && s.y[i] > 0.3) high++;
  assert.ok(high > 1700, `${high} of 2000`);
});
test('flakes find their places in the writing', () => {
  const s = fresh(3000), f = new Fluid(24, FLOOR), t = []; for (let i = 0; i < 900; i++) t.push(((i % 30) - 15) * 0.03, 0.2 + Math.floor(i / 30) * 0.012, 0.2);
  assert.equal(s.write(new Float32Array(t)), 900); run(s, f, 4);
  let worst = 0; for (let i = 0; i < s.count; i++) if (s.state[i] === 2) { const k = s.tx[i] * 3; worst = Math.max(worst, Math.hypot(s.x[i] - t[k], s.y[i] - t[k + 1], s.z[i] - t[k + 2])); }
  assert.ok(worst < 0.012, String(worst)); s.release(); assert.equal(s.writing, 0);
});
