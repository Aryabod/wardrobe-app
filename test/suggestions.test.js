import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanWeather } from '../app/core/weather.js';
import { shortlist, readOutfits, plainOutfit, currentOption, rejectOption, swapChoices, swapPiece } from '../app/core/suggestions.js';
import { withoutRejected } from '../app/core/outfits.js';
import { readBackup } from '../app/core/backup.js';
import { item } from './helpers.js';

const mild = { minC: 15, maxC: 20, rainChance: 0 };

test('forecasts are checked', () => {
  assert.deepEqual(cleanWeather({ minC: 8.4, maxC: 3, rainChance: 140, sky: 'hail', source: 'javascript:x' }),
    { minC: 3, maxC: 8, rainChance: 100, sky: 'cloud', summary: '', source: null });
  assert.equal(cleanWeather({ minC: '5', maxC: 8 }), null);
  assert.equal(cleanWeather(null), null);
});

test('the shortlist keeps every kind of item', () => {
  const ranked = [...Array.from({ length: 40 }, () => item('t-shirt')), item('sneakers')];
  const short = shortlist(ranked);
  assert.equal(short.length, 13);
  assert.equal(short.at(-1).type, 'sneakers');
});

test('answers become wearable outfits', () => {
  const listed = ['t-shirt', 'shirt', 'jeans', 'sneakers'].map((t) => item(t));
  const [tee, shirt, jeans, sneakers] = listed.map((i) => i.id);
  const outfits = readOutfits({
    outfits: [
      { items: [1, '3', 4], title: 'Easy' },
      { items: [2, 99, 3] },
      { items: [4, 3, 1], title: 'Same again' },
      { items: [77] },
      null,
    ],
  }, listed, mild);
  assert.deepEqual(outfits.map((o) => o.ids), [[tee, jeans, sneakers], [shirt, jeans, sneakers]]);
  assert.equal(outfits[0].title, 'Easy');
  const [clash] = readOutfits({ outfits: [{ items: [1, 2, 3, 4], title: 'Two tops', why: 'The shirt', tip: 'The shirt' }] }, listed, mild);
  assert.deepEqual([clash.ids, clash.title, clash.why, clash.tip], [[tee, jeans, sneakers], 'Today’s outfit', '', ''], 'nothing is said about a piece that was left out');
  assert.deepEqual(readOutfits('nonsense', listed, mild), []);
  assert.deepEqual(plainOutfit(listed, mild).ids, [tee, jeans, sneakers]);
  assert.equal(plainOutfit([], mild), null);
});

test('"Not this" walks through the options, then starts over', () => {
  const clean = ['t-shirt', 'shirt', 'jeans'].map((t) => item(t));
  const [tee, shirt, jeans] = clean.map((i) => i.id);
  let look = { options: [{ ids: [tee, jeans] }, { ids: [shirt, jeans] }], rejected: [] };
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const option = currentOption(look, clean) ?? plainOutfit(withoutRejected(clean, look.rejected), mild, look.seen);
    seen.push(option.ids.find((id) => id !== jeans));
    look = rejectOption(look, option, clean);
  }
  assert.deepEqual(seen, [tee, shirt, tee, shirt]);
});

test('"Not this" says when nothing else is possible', () => {
  const clean = ['t-shirt', 'jeans'].map((t) => item(t));
  assert.equal(rejectOption({ options: [], rejected: [] }, { ids: clean.map((i) => i.id) }, clean), null);
});

test('an option with an item in the laundry is skipped', () => {
  const [tee, shirt, jeans] = ['t-shirt', 'shirt', 'jeans'].map((t) => item(t));
  const look = { options: [{ ids: [tee.id, jeans.id] }, { ids: [shirt.id, jeans.id] }], rejected: [] };
  assert.equal(currentOption(look, [shirt, jeans]), look.options[1]);
});

test('backups are read back and cleaned', () => {
  const good = { ...item('jeans', { wears: 2, totalWears: 9, lastWorn: '2026-12-01', wearLimit: null, photo: 'p1' }), extra: 'x' };
  const backup = {
    app: 'wardrobe',
    version: 1,
    settings: { city: 'Oslo', occasions: { party: ['formal', 'nope'], bad: [] }, limits: { jeans: 6, rocket: 1, shirt: -2 }, styles: [] },
    items: [good, { id: '../x', type: 'jeans' }, { ...good, id: 'b', wears: -5, wearLimit: 'x', lastWorn: 'today' }],
    lookbook: [{ id: 'l1', photo: 'p2' }],
    photos: { p1: 'data:image/jpeg;base64,AA==' },
  };
  const { settings, items, lookbook } = readBackup(JSON.stringify(backup));
  assert.deepEqual(settings, { city: 'Oslo', styleNotes: '', occasions: { party: ['formal'] }, limits: { jeans: 6 } });
  assert.deepEqual(items.map((i) => i.id), [good.id, 'b']);
  assert.equal(items[0].data.extra, undefined);
  assert.deepEqual([items[0].data.wears, items[0].data.totalWears, items[0].data.wearLimit, items[0].data.lastWorn], [2, 9, null, '2026-12-01']);
  assert.deepEqual([items[1].data.wears, 'wearLimit' in items[1].data, 'lastWorn' in items[1].data], [0, false, false]);
  assert.equal(lookbook[0].data.photo, 'p2');
  assert.throws(() => readBackup('{'), /damaged/);
  assert.throws(() => readBackup('{"app":"other"}'), /not a wardrobe/);
  assert.throws(() => readBackup('{"app":"wardrobe","version":9}'), /different version/);
});

test('one piece can be swapped for another that fits the rest', () => {
  const [tee, shirt, sweater, hoodie, jeans, chinos, sneakers, hat, belt] = ['t-shirt', 'shirt', 'sweater', 'hoodie', 'jeans', 'trousers', 'sneakers', 'hat', 'belt'].map((type) => item(type));
  const all = [tee, shirt, sweater, hoodie, jeans, chinos, sneakers, hat, belt];
  assert.deepEqual(swapChoices([tee, sweater, jeans], tee, all), [shirt], 'a sweater is already worn over it');
  assert.deepEqual(swapChoices([tee, sweater, jeans], sweater, all), [hoodie]);
  assert.deepEqual(swapChoices([tee, jeans], tee, all), [shirt, sweater, hoodie]);
  assert.deepEqual(swapChoices([tee, jeans, sneakers], jeans, all), [chinos]);
  assert.deepEqual(swapChoices([tee, jeans, sneakers], sneakers, all), []);
  assert.deepEqual(swapChoices([tee, jeans, hat], hat, all), [belt]);
});

test('a swapped outfit is shown, also with a piece that was rejected before', () => {
  const [tee, shirt, jeans] = ['t-shirt', 'shirt', 'jeans'].map((type) => item(type));
  const option = { ids: [tee.id, jeans.id], title: 'a' };
  const look = swapPiece({ options: [{ ids: [shirt.id, jeans.id], title: 'b' }, option], rejected: [shirt.id] }, option, tee, shirt, { title: 'c' });
  assert.deepEqual(currentOption(look, [tee, shirt, jeans]), { ids: [shirt.id, jeans.id], title: 'c' });
});

test('a frost forecast is used', () => {
  const { minC, maxC } = cleanWeather({ minC: -12, maxC: -3 });
  assert.deepEqual([minC, maxC], [-12, -3]);
});

test('a backup keeps everything the app needs later', () => {
  const settings = { city: 'Oslo', styleNotes: 'plain '.repeat(50).trim(), styles: ['smart'], budgets: [{ name: 'low', max: 25 }], occasions: { office: ['formal'] }, limits: { jeans: null } };
  const { id, ...data } = {
    ...item('shirt', { name: 'Club shirt', colour2: 'red', pattern: 'checks', needsIroning: true, seasons: ['summer'] }), photo: 'p1', addedAt: '2026-01-01', wears: 1, totalWears: 4, lastWorn: '2026-12-01', washedOn: '2026-11-30', wearLimit: 2,
  };
  const read = readBackup(JSON.stringify({ app: 'wardrobe', version: 1, settings, items: [{ id, ...data }], lookbook: [{ id: 'l', photo: 'p2', addedAt: '2026-01-02' }] }));
  assert.deepEqual(read.settings, settings);
  assert.deepEqual(read.items, [{ id, data }]);
  assert.deepEqual(read.lookbook[0].data, { photo: 'p2', addedAt: '2026-01-02' });
});

test('a chance of rain is understood in every form', () => {
  const chance = (more) => cleanWeather({ minC: 1, maxC: 5, ...more }).rainChance;
  assert.deepEqual([chance({ rainChance: '60%' }), chance({ sky: 'rain' }), chance({ sky: 'sun' })], [60, 80, 0]);
});

test('an outfit with a type that was corrected later is not shown', () => {
  const [tee, jeans] = [item('t-shirt'), item('jeans')];
  const look = { options: [{ ids: [tee.id, jeans.id] }], rejected: [] };
  assert.equal(currentOption(look, [{ ...tee, type: 'trousers' }, jeans]), undefined);
});

test('his own mix stays his own when a piece is swapped', () => {
  const [tee, shirt, jeans, trousers] = ['t-shirt', 'shirt', 'jeans', 'trousers'].map((type) => item(type));
  const option = { ids: [tee.id, shirt.id, jeans.id], own: true };
  const look = swapPiece({ options: [option], rejected: [] }, option, jeans, trousers, {});
  assert.deepEqual(currentOption(look, [tee, shirt, jeans, trousers])?.ids, [tee.id, shirt.id, trousers.id]);
});
