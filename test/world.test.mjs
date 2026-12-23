import test from 'node:test';
import assert from 'node:assert/strict';
import { growWorld, WORLDS, MOODS } from '../src/world.js';
import { makeRng } from '../src/rng.js';

const r = makeRng('names'), names = ['Anna', 'Lovi', 'Kristóf', '', '雪', 'a', 'Maria del Carmen', '1956'];
while (names.length < 70) names.push(Array.from({ length: r.int(2, 9) }, () => String.fromCharCode(r.int(97, 122))).join(''));
const worlds = names.map((n) => [n, growWorld(n)]);

test('the same name grows the same globe, however it is typed', () => {
  const a = growWorld('Anna'), b = growWorld('  ANNA ');
  assert.deepEqual(a.info, b.info);
  assert.deepEqual(a.mesh, b.mesh);
  assert.notDeepEqual(a.info, growWorld('Anne').info);
});
test('known names keep their globes between releases', () => {
  const kind = (n) => { const i = growWorld(n).info; return `${i.kind} ${i.mood} ${i.guest}`; };
  assert.equal(kind('Anna'), 'village morning snowman');
  assert.equal(kind('Gábor'), 'nordic night whale');
  assert.equal(kind('Kristóf'), 'alpine aurora dragon');
});
test('every globe is whole, inhabited and fits under the glass', () => {
  for (const [n, w] of worlds) {
    assert.ok(w.info.houses >= 3, `${n}: only ${w.info.houses} houses`);
    assert.ok(w.info.guestAt?.every(Number.isFinite), `${n}: nowhere to find the ${w.info.guest}`);
    let far = 0;
    for (let i = 0; i < w.mesh.length; i++) if (!Number.isFinite(w.mesh[i])) assert.fail(`${n}: broken vertex`);
    for (let i = 0; i < w.mesh.length; i += 10) far = Math.max(far, Math.hypot(w.mesh[i], w.mesh[i + 1], w.mesh[i + 2]));
    assert.ok(far < 0.985, `${n}: something pokes through the glass (${far.toFixed(3)})`);
  }
});
test('buildings, lamps and people do not stand inside each other', () => {
  for (const [n, w] of worlds) {
    const s = w.spots.filter((q) => !['pine', 'view', 'fence'].includes(q.what));
    for (let i = 0; i < s.length; i++) for (let j = 0; j < i; j++)
      assert.ok(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z) >= s[i].r + s[j].r - 1e-9, `${n}: ${s[i].what} in ${s[j].what}`);
  }
});
test('every kind of place and every hour turns up', () => {
  const seen = new Set(worlds.flatMap(([, w]) => [w.info.kind, w.info.mood]));
  for (const k of [...Object.keys(WORLDS), ...Object.keys(MOODS)]) assert.ok(seen.has(k), k);
});
