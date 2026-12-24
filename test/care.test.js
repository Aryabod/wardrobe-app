import test from 'node:test';
import assert from 'node:assert/strict';
import { wearLimit, inLaundry, wear, wash } from '../app/core/laundry.js';
import { ironingList } from '../app/core/ironing.js';
import { localDate, addDays, daysBetween, nextSaturday, season } from '../app/core/dates.js';
import { TYPES } from '../app/core/vocabulary.js';
import { item } from './helpers.js';

test('default wear limits', () => {
  const limits = { 't-shirt': 1, sweater: 3, jeans: 4, jacket: 10, coat: null, sneakers: null, hat: null };
  for (const [type, limit] of Object.entries(limits)) assert.equal(wearLimit(item(type)), limit, type);
  for (const [type, { slot, limit }] of Object.entries(TYPES)) if (slot === 'base') assert.equal(limit, 1, `${type} is a first layer`);
});

test('item override beats settings, settings beat the default', () => {
  assert.equal(wearLimit(item('jeans'), { jeans: 6 }), 6);
  assert.equal(wearLimit(item('jeans', { wearLimit: 2 }), { jeans: 6 }), 2);
  assert.equal(wearLimit(item('jeans', { wearLimit: null }), { jeans: 6 }), null);
});

test('an item goes to laundry at its limit and comes back when washed', () => {
  let sweater = item('sweater');
  for (const day of ['2026-12-01', '2026-12-02']) sweater = wear(sweater, day);
  assert.equal(inLaundry(sweater), false);
  sweater = wear(sweater, '2026-12-03');
  assert.equal(inLaundry(sweater), true);
  sweater = wash(sweater, '2026-12-04');
  assert.equal(inLaundry(sweater), false);
  assert.equal(sweater.totalWears, 3);
  assert.equal(sweater.washedOn, '2026-12-04');
});

test('coats are never in laundry', () => {
  assert.equal(inLaundry(item('coat', { wears: 500 })), false);
});

test('logging the same day twice counts once, unless washed in between', () => {
  const once = wear(item('jeans'), '2026-12-01');
  assert.equal(wear(once, '2026-12-01').wears, 1);
  assert.equal(wear(wash(once, '2026-12-01'), '2026-12-01').totalWears, 2);
});

test('dates', () => {
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(nextSaturday('2026-12-22'), '2026-12-26');
  assert.equal(nextSaturday('2026-12-26'), '2026-12-26');
  assert.equal(nextSaturday('2026-12-27'), '2027-01-02');
  assert.deepEqual(['2026-12-01', '2026-02-28', '2026-03-01', '2026-08-31', '2026-09-01'].map(season),
    ['winter', 'winter', 'spring', 'summer', 'autumn']);
});

test('ironing list covers washes since last Saturday', () => {
  const shirt = (washedOn, more) => item('shirt', { needsIroning: true, washedOn, wears: 0, ...more });
  const thisWeek = shirt('2026-12-21');
  const lastSaturday = shirt('2026-12-19');
  const items = [
    thisWeek,
    lastSaturday,
    shirt('2026-12-18'),
    shirt(undefined),
    shirt('2026-12-21', { needsIroning: false }),
    shirt('2026-12-21', { wears: 2 }),
  ];
  assert.deepEqual(ironingList(items, '2026-12-22'), [thisWeek, lastSaturday]);
  assert.deepEqual(ironingList(items, '2026-12-26'), [thisWeek, lastSaturday], 'still listed on ironing day');
  assert.deepEqual(ironingList(items, '2026-12-27'), [], 'cleared the day after');
});

test('just after midnight it is already the new day', () => {
  const { TZ } = process.env;
  process.env.TZ = 'Europe/Oslo';
  assert.equal(localDate(new Date(2027, 0, 1, 0, 30)), '2027-01-01');
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

test('the ironing list follows your own wear limits', () => {
  const shirt = item('shirt', { needsIroning: true, washedOn: '2026-12-21', wears: 1 });
  assert.deepEqual([ironingList([shirt], '2026-12-22', { shirt: 3 }), ironingList([shirt], '2026-12-22')], [[shirt], []]);
});
