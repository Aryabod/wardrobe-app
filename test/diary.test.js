import test from 'node:test';
import assert from 'node:assert/strict';
import { entriesOf, nextFeeling, questionFor } from '../app/core/diary.js';
import { asFelt } from '../app/core/weather.js';
import { readBackup } from '../app/core/backup.js';
import { item } from './helpers.js';

const today = '2027-01-10';
const day = (id, outfit) => ({ id, outfits: { 'office|casual': { ids: ['a'], occasion: 'office', style: 'casual', ...outfit } } });
const cold = { minC: 0, maxC: 5 };

test('the diary lists the newest day first, with every outfit of a day', () => {
  const diary = [day('2027-01-02'), { id: '2027-01-09', outfits: { a: { ids: ['x'] }, b: { ids: ['y'] } } }, { id: '2027-01-03' }];
  assert.deepEqual(entriesOf(diary).map(({ date, key }) => `${date} ${key}`), ['2027-01-09 a', '2027-01-09 b', '2027-01-02 office|casual']);
});

test('a day without a logged outfit is asked about once, and never one day after the other', () => {
  const ask = (more) => questionFor({ today, last: null, diary: [], items: [], ...more });
  const last = { date: '2027-01-09', ids: ['a'], occasion: 'office', style: 'casual' };
  const worn = (lastWorn) => [item('jeans', { lastWorn })];
  assert.equal(ask(), null, 'a new user');
  assert.deepEqual(ask({ last }), { kind: 'wore', ...last });
  assert.equal(ask({ last, items: worn('2027-01-09') }), null, 'logged piece by piece');
  assert.deepEqual(ask({ last: { ...last, date: '2027-01-08' }, items: worn('2027-01-08') }), { kind: 'wore', date: '2027-01-09', ids: null }, 'the app was not opened yesterday');
  assert.deepEqual(ask({ items: worn('2027-01-05') }), { kind: 'laundry' }, 'after days away');
  assert.equal(ask({ items: worn(today) })?.kind, undefined, 'today says nothing about yesterday');
});

test('whether it was warm enough is only asked after a cold or hot day, and stops after three good ones', () => {
  const ask = (diary) => questionFor({ today, last: null, diary, items: [] });
  assert.equal(ask([day('2027-01-09', cold)]).kind, 'felt');
  assert.equal(ask([day('2027-01-09', { minC: 14, maxC: 18 })]), null);
  assert.equal(ask([day('2027-01-09')]), null, 'no forecast was known');
  assert.equal(ask([day('2027-01-09', { ...cold, felt: 'cold' })]), null, 'already answered');
  const good = ['06', '07', '08'].map((d) => day(`2027-01-${d}`, { ...cold, felt: 'fine' }));
  assert.equal(ask([day('2027-01-09', cold), ...good]), null);
  assert.equal(ask([day('2027-01-09', cold), ...good.slice(1)]).kind, 'felt');
});

test('only the same answer twice in a row changes how warm he is dressed, and never by much', () => {
  const before = (felt) => [day('2027-01-08', { ...cold, felt })];
  assert.equal(nextFeeling(0, 'cold', []), 0);
  assert.equal(nextFeeling(0, 'cold', before('warm')), 0);
  assert.equal(nextFeeling(0, 'cold', before('cold')), 1);
  assert.equal(nextFeeling(1, 'warm', before('warm')), 0);
  assert.equal(nextFeeling(2, 'fine', before('fine')), 2);
  assert.deepEqual([nextFeeling(3, 'cold', before('cold')), nextFeeling(-3, 'warm', before('warm'))], [3, -3]);
  const weather = { ...cold, rainChance: 10 };
  assert.deepEqual(asFelt(weather, 2), { minC: -2, maxC: 3, rainChance: 10 });
  assert.deepEqual(asFelt(weather), weather);
});

test('a backup keeps the diary and the new marks on clothes, and drops what is damaged', () => {
  const { id, ...data } = { ...item('shirt', { creased: true, away: true, never: ['b'] }), wears: 0, totalWears: 0 };
  const outfit = { ids: ['a', 'b'], occasion: 'office', style: 'casual', title: 'Good', ...cold, felt: 'cold' };
  const read = readBackup(JSON.stringify({
    app: 'wardrobe', version: 1, settings: { feelsCold: 2 }, items: [{ id, ...data }, { ...item('jeans'), id: 'c', away: 'yes', never: ['../x', 5], creased: 1 }], lookbook: [],
    diary: [{ id: '2027-01-09', outfits: { 'office|casual': outfit, bad: { ids: 'x' }, worse: null } }, { id: 'today', outfits: {} }],
  }));
  assert.equal(read.settings.feelsCold, 2);
  assert.deepEqual([read.items[0].data.creased, read.items[0].data.away, read.items[0].data.never], [true, true, ['b']]);
  assert.deepEqual(['away', 'never', 'creased'].filter((key) => key in read.items[1].data), []);
  assert.deepEqual(read.diary, [{ id: '2027-01-09', data: { outfits: { 'office|casual': outfit } } }]);
  const old = readBackup(JSON.stringify({ app: 'wardrobe', version: 1, settings: { feelsCold: 40 }, items: [] }));
  assert.deepEqual([old.diary, 'feelsCold' in old.settings], [[], false], 'a backup from before the diary');
});
