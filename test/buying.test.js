import test from 'node:test';
import assert from 'node:assert/strict';
import { similarItems, verdict } from '../app/core/buying.js';

test('only the same type and colour counts as similar', () => {
  const jeans = { type: 'jeans', colour: 'navy' };
  const items = [jeans, { type: 'jeans', colour: 'black' }, { type: 'chinos', colour: 'navy' }, { type: 'jeans', colour: null }];
  assert.deepEqual(similarItems({ type: 'jeans', colour: 'navy' }, items), [jeans]);
  assert.deepEqual(similarItems({ type: 'jeans', colour: null }, items), [], 'unknown colour');
});

test('different example pictures are not similar, an unknown one still can be', () => {
  const coat = (example) => ({ type: 'coat', colour: 'black', example });
  assert.equal(similarItems(coat('puffer'), [coat('long-coat')]).length, 0);
  assert.equal(similarItems(coat('puffer'), [coat('puffer'), coat(undefined)]).length, 2);
  assert.equal(similarItems(coat(undefined), [coat('puffer')]).length, 1, 'a photo from a shop');
});

test('owning similar clothes counts more than good matches', () => {
  assert.equal(verdict(2, 9).title, 'Probably not');
  assert.equal(verdict(1, 9).title, 'Think twice');
  assert.equal(verdict(0, 3).title, 'Good buy');
  assert.equal(verdict(0, 2).title, 'Hard to combine');
  assert.match(verdict(0, 0).text, /none of your clothes/);
});
