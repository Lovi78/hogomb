import test from 'node:test';
import assert from 'node:assert/strict';
import { compose } from '../src/music.js';
import { paginate } from '../src/writing.js';

const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11] };
const names = ['Anna', 'Bence', 'Zsófi', 'Lovi', '雪', '', '!!!', 'Maximilian', 'Jo', 'Kata', 'Noah', 'Emma'];

test('every name has its own tune, always the same one', () => {
  assert.deepEqual(compose('Anna'), compose(' anna'));
  const tunes = new Set(names.map((n) => JSON.stringify(compose(n).notes))); assert.ok(tunes.size >= names.length - 1);
});
test('tunes stay in key, fill their bars and come home', () => {
  for (const n of names) {
    const { notes, root, mode, meter, bars } = compose(n), tune = notes.filter((q) => q.part === 'tune');
    for (const q of notes) { assert.ok(SCALE[mode].includes((((q.midi - root) % 12) + 12) % 12), `${n}: ${q.midi}`); assert.ok(q.midi >= 48 && q.midi <= 100, `${n}: ${q.midi} is off the comb`); }
    assert.equal(tune.reduce((s, q) => s + q.len, 0), meter * bars);
    assert.equal((tune.at(-1).midi - root) % 12, 0);
  }
});
test('messages are split into pages without losing a word', () => {
  const msg = 'Boldog karácsonyt kívánok neked és az egész családnak, sok hóval és kevés rohanással!', pages = paginate(msg);
  assert.equal(pages.flat().join(' '), msg);
  for (const p of pages) { assert.ok(p.length >= 1 && p.length <= 3); for (const l of p) assert.ok(l.length <= 15 || !l.includes(' ')); }
  assert.deepEqual(paginate('   '), []);
});
