import test from 'node:test';
import assert from 'node:assert/strict';
import { verdict } from '../app/core/buying.js';

test('owning similar clothes counts more than good matches', () => {
  assert.equal(verdict(2, 9).title, 'Probably not');
  assert.equal(verdict(1, 9).title, 'Think twice');
  assert.equal(verdict(0, 3).title, 'Good buy');
  assert.equal(verdict(0, 2).title, 'Hard to combine');
  assert.match(verdict(0, 0).text, /none of your clothes/);
});
