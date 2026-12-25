import test from 'node:test';
import assert from 'node:assert/strict';
import { wearLimit, inLaundry, iron, rewear, soil, unwear, wear, wash } from '../app/core/laundry.js';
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

test('washed clothes stay on the ironing list until they are ironed or worn', () => {
  const shirt = wash(item('shirt', { needsIroning: true, wears: 1 }), '2026-12-21');
  const listed = (one, day) => ironingList([one], day).length === 1;
  assert.deepEqual(['2026-12-22', '2026-12-26', '2026-12-27', '2027-03-01'].map((day) => listed(shirt, day)), [true, true, true, true]);
  assert.equal(listed(iron(shirt), '2026-12-22'), false);
  const worn = wear({ ...shirt, wearLimit: 3 }, '2026-12-23');
  assert.equal(listed(worn, '2026-12-24'), false);
  const { wears, totalWears = 0, lastWorn = null, washedOn, creased } = shirt;
  assert.equal(listed(unwear(worn, { wears, totalWears, lastWorn, washedOn, creased }, '2026-12-23'), '2026-12-24'), true, 'Undo makes it creased again');
  assert.equal(listed(wash(item('t-shirt'), '2026-12-21'), '2026-12-22'), false, 'a t-shirt is not ironed');
});

test('a wear logged a day later does not undo a wash in between', () => {
  const shirt = item('shirt', { wears: 0, totalWears: 4, lastWorn: '2026-12-01', washedOn: '2026-12-02' });
  const late = wear(shirt, '2026-12-20', '2026-12-21');
  assert.deepEqual([late.wears, late.totalWears, late.lastWorn], [1, 5, '2026-12-20']);
  const washed = wear({ ...shirt, washedOn: '2026-12-21' }, '2026-12-20', '2026-12-21');
  assert.deepEqual([washed.wears, washed.totalWears, washed.lastWorn], [0, 5, '2026-12-20']);
  const jeans = wear(item('jeans', { wears: 1, totalWears: 1, lastWorn: '2026-12-21' }), '2026-12-20', '2026-12-21');
  assert.deepEqual([jeans.wears, jeans.lastWorn], [2, '2026-12-21'], 'already worn today');
});

test('a spill sends clothes to the laundry early', () => {
  const jeans = soil(item('jeans', { wears: 1, totalWears: 5 }));
  assert.deepEqual([inLaundry(jeans), jeans.totalWears], [true, 5]);
  assert.equal(inLaundry(wash(jeans, '2026-12-21')), false);
  assert.equal(inLaundry(rewear(jeans)), false);
  assert.equal(inLaundry(soil(item('coat'))), false, 'coats are never washed');
});

test('Undo only takes back the wear of today', () => {
  const before = { wears: 0, totalWears: 0, lastWorn: null, washedOn: null, creased: true };
  const today = '2026-12-21';
  const state = ({ wears, totalWears, lastWorn }) => [wears, totalWears, lastWorn];
  const worn = wear(item('jeans', before), today);
  assert.deepEqual(state(unwear(worn, before, today)), [0, 0, null]);
  assert.deepEqual(state(unwear(wear(worn, '2026-12-20', today), before, today)), [1, 1, '2026-12-20'], 'yesterday was logged later');
  assert.equal(inLaundry(unwear(soil(worn), before, today)), true, 'put in the laundry later');
  const washed = item('jeans', { ...before, washedOn: '2026-12-20' });
  assert.deepEqual(state(unwear(wear(wear(washed, today), '2026-12-20', today), washed, today)), [0, 1, '2026-12-20']);
});

test('logging yesterday again after a failure counts once, also for what was worn today', () => {
  const jeans = wear(item('jeans'), '2026-12-21');
  const once = wear(jeans, '2026-12-20', '2026-12-21');
  assert.deepEqual([once.wears, once.totalWears], [2, 2]);
  assert.equal(wear(once, '2026-12-20', '2026-12-21'), once);
  assert.equal(wear(once, '2026-12-22').wears, 3);
});
