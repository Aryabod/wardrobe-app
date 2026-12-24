import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMask } from '../app/core/mask.js';

const SIZE = 40;
function map(...blocks) {
  const raw = new Float32Array(SIZE * SIZE);
  for (const [left, top, right, bottom] of blocks) {
    for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) raw[y * SIZE + x] = 1;
  }
  return raw;
}

// A photo with a background of one colour and blocks of grey on it.
function photo(background, ...blocks) {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4).fill(background);
  for (const [left, top, right, bottom, grey] of blocks) {
    for (let y = top; y < bottom; y += 1) pixels.fill(grey, (y * SIZE + left) * 4, (y * SIZE + right) * 4);
  }
  return pixels;
}
const plain = photo(255);
const at = (mask, x, y) => mask.alpha[y * SIZE + x];

test('a pair of shoes is kept, loose bits are not', () => {
  const { alpha, box } = cleanMask(map([2, 5, 12, 25], [21, 5, 31, 24], [38, 0, 40, 2]), SIZE, plain);
  assert.deepEqual(box, { left: 2, top: 5, right: 31, bottom: 25 });
  assert.equal(alpha[5 * SIZE + 2], 255);
  assert.equal(alpha[5 * SIZE + 21], 255);
  assert.equal(alpha[39], 0, 'the loose bit');
  assert.equal(alpha[0], 0);
});

test('no cut-out without a clear piece', () => {
  assert.equal(cleanMask(map(), SIZE, plain), null);
  assert.equal(cleanMask(map([0, 0, 4, 4]), SIZE, plain), null);
});

// A dark piece from 2 to 37 with one part, from 2 to right and bottom, that was not clearly seen.
function withPart(level, right = 20, bottom = 20) {
  const raw = map([2, 2, 37, 37]);
  for (let y = 2; y < bottom; y += 1) raw.fill(level, y * SIZE + 2, y * SIZE + right);
  return raw;
}

test('a white part on a white background is kept', () => {
  const mask = cleanMask(withPart(0.2), SIZE, photo(255, [2, 2, 37, 37, 40], [2, 2, 20, 20, 230]));
  assert.equal(at(mask, 5, 5), 255);
  assert.deepEqual(mask.box, { left: 2, top: 2, right: 37, bottom: 37 });
});

test('a half seen part does not stay see-through', () => {
  assert.equal(at(cleanMask(withPart(0.55), SIZE, photo(255, [2, 2, 37, 37, 40], [2, 2, 20, 20, 230])), 5, 5), 255);
});

test('shadows and openings are not added', () => {
  assert.equal(at(cleanMask(withPart(0), SIZE, photo(255, [2, 2, 37, 37, 40], [2, 2, 20, 20, 200])), 5, 5), 0, 'shadow');
  const ring = map([2, 2, 37, 37]);
  for (let y = 10; y < 28; y += 1) ring.fill(0, y * SIZE + 10, y * SIZE + 28);
  const rolledBelt = photo(255, [2, 2, 37, 37, 40], [10, 10, 28, 28, 255]);
  assert.equal(at(cleanMask(ring, SIZE, rolledBelt), 19, 19), 0, 'opening');
  assert.equal(at(cleanMask(ring.map((value) => value || 0.05), SIZE, rolledBelt), 19, 19), 0, 'opening the map was not sure about');
});

test('a thin strip of shadow along the piece is not added', () => {
  assert.equal(at(cleanMask(withPart(0.2, 37, 10), SIZE, photo(255, [2, 2, 37, 37, 40], [2, 2, 37, 10, 230])), 5, 5), 0);
});

test('background that reaches the edge of the photo is not added', () => {
  assert.equal(at(cleanMask(withPart(0.2), SIZE, photo(255, [2, 2, 37, 37, 40], [2, 2, 20, 20, 253])), 5, 5), 0);
});

test('on a busy background nothing is added', () => {
  const busy = photo(255, [2, 2, 37, 37, 40], [2, 2, 20, 20, 230], [0, 0, 40, 1, 90], [0, 39, 40, 40, 150]);
  assert.equal(at(cleanMask(withPart(0.2), SIZE, busy), 5, 5), 0);
});
