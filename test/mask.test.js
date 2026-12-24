import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMask } from '../app/core/mask.js';

const SIZE = 20;
function map(...blocks) {
  const raw = new Float32Array(SIZE * SIZE);
  for (const [left, top, right, bottom] of blocks) {
    for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) raw[y * SIZE + x] = 1;
  }
  return raw;
}

test('a pair of shoes is kept, loose bits are not', () => {
  const { alpha, box } = cleanMask(map([2, 5, 8, 15], [11, 5, 17, 14], [19, 0, 20, 2]), SIZE);
  assert.deepEqual(box, { left: 2, top: 5, right: 17, bottom: 15 });
  assert.equal(alpha[5 * SIZE + 2], 255);
  assert.equal(alpha[5 * SIZE + 11], 255);
  assert.equal(alpha[19], 0, 'the loose bit');
  assert.equal(alpha[0], 0);
});

test('no cut-out without a clear piece', () => {
  assert.equal(cleanMask(map(), SIZE), null);
  assert.equal(cleanMask(map([0, 0, 2, 2]), SIZE), null);
});
