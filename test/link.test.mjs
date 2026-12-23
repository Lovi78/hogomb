import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeGift, decodeGift, LIMITS } from '../src/link.js';

test('a gift survives the trip through a URL', () => {
  for (const g of [
    { to: 'Anna', msg: 'Boldog karácsonyt! ❄️', from: 'Lovi' },
    { to: 'Árvíztűrő Tükörfúrógép', msg: 'őűŐŰ "quotes" <b>&amp;</b> \\ / + =', from: '雪子' },
    { to: 'x', msg: '', from: '' },
  ]) {
    const hash = encodeGift(g);
    assert.match(hash, /^#1[\w-]+$/);
    assert.deepEqual(decodeGift(hash), g);
  }
});
test('long or odd input is trimmed, not broken', () => {
  const g = decodeGift(encodeGift({ to: '🎄'.repeat(99), msg: 'a\nb\u0000c', from: ' Z ' }));
  assert.equal([...g.to].length, LIMITS.to);
  assert.equal(g.msg, 'a b c');
  assert.equal(g.from, 'Z');
});
test('anything that is not a gift is ignored', () => {
  for (const h of ['', '#', '#1', '#hello', '#1!!!', '#1AAAA', '#1' + btoa('{"to":1}'), '#1' + btoa('[1,2,3]'), '#1' + btoa('["","",""]'), null, undefined]) assert.equal(decodeGift(h), null, String(h));
});
