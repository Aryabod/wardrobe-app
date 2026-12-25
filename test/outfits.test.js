import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTags } from '../app/core/tags.js';
import { OCCASIONS } from '../app/core/vocabulary.js';
import { weatherScore, formalityScore, seasonScore, recencyScore, rankItems, suitsDay } from '../app/core/scoring.js';
import { bannedPairs, dropClashes, completeOutfit, mainPieces, withoutRejected, suitable, suitableAround } from '../app/core/outfits.js';
import { runningLow, wardrobeGaps } from '../app/core/gaps.js';
import { item } from './helpers.js';

const cold = { minC: 1, maxC: 5, rainChance: 10 };
const mild = { minC: 15, maxC: 20, rainChance: 10 };
const hot = { minC: 27, maxC: 32, rainChance: 0 };
const types = (outfit) => outfit?.map((i) => i.type);

test('tags are limited to known values', () => {
  assert.deepEqual(cleanTags({
    name: ' FC Barcelona\n home jersey ', colour2: 'dark red', pattern: 'Stripes',
    type: 'T-Shirt', colour: 'cream/beige', warmth: 'light', formality: 'Smart Casual', seasons: ['Summer', 'monsoon'], needsIroning: 'yes',
  }), {
    name: 'FC Barcelona home jersey', colour2: 'red', pattern: 'stripes',
    type: 't-shirt', colour: 'cream', warmth: 'light', formality: 'smart-casual', seasons: ['summer'], needsIroning: false,
  });
  assert.deepEqual(['dark green', 'Gray', 'light blue', 'Light gold', 'charcoal', 'constructor'].map((colour) => cleanTags({ colour }).colour),
    ['green', 'grey', 'light-blue', 'light-gold', 'grey', null]);
  assert.equal(cleanTags(null).type, null);
  assert.deepEqual(['null', 'N/A', ' ', 'Nonesuch FC'].map((name) => cleanTags({ name }).name), [null, null, null, 'Nonesuch FC']);
});

test('weather prefers warm items in the cold and light ones in the heat', () => {
  const warm = item('sweater', { warmth: 'warm' });
  const light = item('t-shirt', { warmth: 'light' });
  assert.ok(weatherScore(warm, cold) > weatherScore(light, cold));
  assert.ok(weatherScore(light, hot) > weatherScore(warm, hot));
  assert.equal(weatherScore(item('shorts'), cold), 0.05);
  const swing = { minC: 8, maxC: 27, rainChance: 0 };
  assert.ok(weatherScore(item('coat', { warmth: 'warm' }), swing) < weatherScore(item('jacket'), swing));
});

test('formality, season and recency', () => {
  assert.equal(formalityScore(item('shirt', { formality: 'formal' }), OCCASIONS.office), 1);
  assert.equal(formalityScore(item('shirt', { formality: 'casual' }), OCCASIONS.office), 0.5);
  assert.equal(formalityScore(item('shirt', { formality: 'very-formal' }), ['very-casual']), 0.15);
  const inSeasons = (...seasons) => seasonScore(item('shirt', { seasons }), '2026-12-22', mild);
  assert.deepEqual([inSeasons(), inSeasons('winter'), inSeasons('spring'), inSeasons('summer')], [1, 1, 0.6, 0.2]);
  assert.equal(recencyScore(item('shirt'), '2026-12-22'), 1);
  assert.equal(recencyScore(item('shirt', { lastWorn: '2026-12-22' }), '2026-12-22'), 0.1);
  assert.equal(recencyScore(item('shirt', { lastWorn: '2026-12-01' }), '2026-12-22'), 1);
});

test('ranking puts the best fit first and breaks ties by last worn', () => {
  const old = item('shirt', { lastWorn: '2026-11-01' });
  const recent = item('shirt', { lastWorn: '2026-12-01' });
  const wrong = item('shirt', { formality: 'very-formal' });
  const ranked = rankItems([wrong, recent, old], { weather: mild, allowed: OCCASIONS.daily, today: '2026-12-22' });
  assert.deepEqual(ranked, [old, recent, wrong]);
});

test('what suits the day depends on the occasion and the weather', () => {
  const office = { weather: cold, allowed: OCCASIONS.office };
  assert.equal(suitsDay(item('jeans', { formality: 'casual' }), office), true);
  assert.equal(suitsDay(item('joggers', { formality: 'very-casual' }), office), false);
  assert.equal(suitsDay(item('joggers', { formality: 'very-casual' }), { weather: cold, allowed: ['very-casual'] }), true);
  assert.equal(suitsDay(item('shorts', { formality: 'very-casual' }), { weather: cold, allowed: ['very-casual'] }), false);
});

test('clashing pieces are dropped, layers are kept', () => {
  const look = ['t-shirt', 'shirt', 'sweater', 'blazer', 'coat', 'jeans', 'shorts', 'sneakers', 'hat', 'hat', 'scarf'].map((t) => item(t));
  assert.deepEqual(types(dropClashes(look)), ['t-shirt', 'sweater', 'blazer', 'coat', 'jeans', 'sneakers', 'hat', 'scarf']);
  assert.deepEqual(types(dropClashes([item('suit'), item('shirt'), item('trousers')])), ['suit', 'shirt']);
});

test('an outfit is completed from the ranking', () => {
  const wardrobe = ['t-shirt', 'jeans', 'sneakers', 'coat'].map((t) => item(t));
  assert.deepEqual(types(completeOutfit([], wardrobe, mild)), ['t-shirt', 'jeans', 'sneakers']);
  assert.deepEqual(types(completeOutfit([], wardrobe, cold)), ['t-shirt', 'jeans', 'sneakers', 'coat']);
  assert.deepEqual(types(completeOutfit([wardrobe[1]], wardrobe, mild)), ['jeans', 't-shirt', 'sneakers']);
  assert.deepEqual(types(completeOutfit([], wardrobe, { ...mild, rainChance: 80 })), ['t-shirt', 'jeans', 'sneakers', 'coat']);
});

test('missing shoes and impossible outfits', () => {
  assert.deepEqual(types(completeOutfit([], [item('shirt'), item('jeans')], mild)), ['shirt', 'jeans']);
  assert.equal(completeOutfit([], [item('shirt'), item('boots')], mild), null);
  assert.equal(completeOutfit([], [], mild), null);
});

test('"Not this" rejects the main pieces and never leaves you without clothes', () => {
  const [tee, shirt, jeans, sneakers, coat] = ['t-shirt', 'shirt', 'jeans', 'sneakers', 'coat'].map((t) => item(t));
  const all = [tee, shirt, jeans, sneakers, coat];
  const rejected = mainPieces([tee, jeans, sneakers, coat]);
  assert.deepEqual(rejected, [tee, jeans]);
  assert.deepEqual(withoutRejected(all, rejected.map((i) => i.id)), [shirt, jeans, sneakers, coat], 'only pair of jeans returns');
  assert.deepEqual(withoutRejected(all, [tee, shirt].map((i) => i.id)), all, 'all tops rejected, so they return');
});

test('gaps list what is missing, most lacking first, by what an outfit may use', () => {
  const office = { office: OCCASIONS.office };
  const smart = { formality: 'smart-casual' };
  const items = [
    item('shirt', smart), item('shirt', smart), item('jeans'), item('joggers', { formality: 'very-casual' }), item('jacket'),
    item('shoes', { ...smart, seasons: ['summer'] }),
  ];
  assert.deepEqual(wardrobeGaps(items, office, 'winter'), [
    { kind: 'shoes', occasion: 'office', want: 1, have: 0 },
    { kind: 'outer layer', occasion: null, want: 1, have: 0 },
    { kind: 'bottom', occasion: 'office', want: 2, have: 1 },
    { kind: 'top', occasion: 'office', want: 3, have: 2 },
  ]);
  assert.deepEqual(wardrobeGaps(items, office, 'summer').map((g) => g.kind), ['bottom', 'top']);
});

test('clothes far from the occasion are left out, unless nothing else is there', () => {
  const joggers = item('joggers', { formality: 'very-casual' });
  const chinos = item('trousers', { formality: 'smart-casual' });
  const shirt = item('shirt', { formality: 'casual' });
  const parka = item('coat', { formality: 'very-casual' });
  assert.deepEqual(suitable([joggers, chinos, shirt, parka], { weather: mild, allowed: OCCASIONS.office }), [chinos, shirt, parka]);
  assert.deepEqual(suitable([joggers, shirt], { weather: mild, allowed: OCCASIONS.office }), [joggers, shirt]);
});

test('a warm coat is not added on a hot rainy day', () => {
  const clothes = [item('t-shirt'), item('shorts'), item('coat', { warmth: 'warm' })];
  const types = (weather) => completeOutfit([], clothes, weather).map(({ type }) => type);
  assert.deepEqual(types({ minC: 20, maxC: 29, rainChance: 80 }), ['t-shirt', 'shorts']);
  assert.deepEqual(types({ minC: 12, maxC: 17, rainChance: 80 }), ['t-shirt', 'shorts', 'coat']);
});

test('spring clothes count for winter, summer-only and bare ones do not', () => {
  const only = (type, seasons) => wardrobeGaps([item(type, { seasons })], { uni: ['casual'] }, 'winter')
    .find((gap) => gap.kind === (type === 'shirt' ? 'top' : 'shoes'))?.have;
  assert.equal(only('shirt', ['spring', 'summer']), 1);
  assert.equal(only('shirt', ['summer']), 0);
  assert.equal(only('sneakers', ['spring', 'summer', 'autumn']), undefined);
  assert.equal(only('sandals', ['spring', 'summer']), 0);
});

test('washing is suggested only when it helps', () => {
  const smart = { formality: 'smart-casual' };
  const office = { office: ['smart-casual'] };
  const [shirt, trousers, second] = [item('shirt', smart), item('trousers', smart), item('trousers', smart)];
  assert.deepEqual(runningLow([shirt, trousers], [second], office, 'winter'), [{ kind: 'bottom', occasion: 'office', left: 1 }]);
  assert.deepEqual(runningLow([shirt, trousers], [], office, 'winter'), [], 'nothing to wash');
  assert.deepEqual(runningLow([shirt, trousers, second], [item('trousers', smart)], office, 'winter'), [], 'enough left');
  assert.deepEqual(runningLow([], [trousers], { gym: ['very-casual'] }, 'winter'), [], 'not for this occasion');
  const casual = [item('t-shirt'), item('t-shirt')];
  assert.deepEqual(runningLow(casual, [shirt], office, 'winter'), [], 'what an outfit may use counts as clean');
});

test('weather, season, occasion and last wear each change the ranking', () => {
  const first = (better, worse, weather = mild) => {
    const [good, bad] = [item('shirt', better), item('shirt', worse)];
    assert.equal(rankItems([bad, good], { weather, allowed: ['casual'], today: '2026-12-22' })[0], good);
  };
  first({ warmth: 'warm' }, { warmth: 'light' }, cold);
  first({ seasons: ['winter'] }, { seasons: ['summer'] });
  first({ formality: 'casual' }, { formality: 'formal' });
  first({ lastWorn: '2026-12-10' }, { lastWorn: '2026-12-21' });
  first({ formality: 'smart-casual' }, { formality: 'casual', lastWorn: '2026-12-21' });
  const inHeat = (season) => seasonScore(item('shirt', { seasons: [season] }), '2026-12-22', hot);
  assert.deepEqual([inHeat('summer'), inHeat('autumn')], [1, 0.6], 'summer clothes in a hot place');
  assert.equal(seasonScore(item('shirt', { seasons: ['winter'] }), '2026-07-01', cold), 1);
});

test('a cold morning alone asks for a coat, and only one', () => {
  const [tee, jeans, coat, jacket] = ['t-shirt', 'jeans', 'coat', 'jacket'].map((type) => item(type));
  const all = [tee, jeans, coat, jacket];
  assert.deepEqual(completeOutfit([], all, { minC: 3, maxC: 14, rainChance: 0 }), [tee, jeans, coat]);
  assert.deepEqual(completeOutfit([jacket], all, cold), [jacket, tee, jeans]);
  assert.deepEqual(completeOutfit([tee, jeans, item('shirt'), item('shorts')], all, mild), [tee, jeans], 'one top, one pair of trousers');
});

test('a sweater counts as a top and a suit as trousers', () => {
  const gaps = wardrobeGaps([item('sweater'), item('suit')], { daily: ['casual'] }, 'summer');
  assert.deepEqual(gaps.map(({ kind, have }) => [kind, have]), [['shoes', 0], ['top', 1], ['bottom', 1]]);
});

test('a tag that is missing gets a value the scoring knows', () => {
  const { warmth, formality } = cleanTags({ type: 'shirt', warmth: 'cosy' });
  assert.deepEqual([warmth, formality], ['medium', 'casual']);
});

const FROST = { minC: 0, maxC: 5, rainChance: 0 };
const typesOf = (outfit) => outfit.map(({ type }) => type).sort();

test('below 8 degrees a shirt gets a warm layer, and only then', () => {
  const clothes = ['shirt', 'jeans', 'sneakers', 'coat', 'sweater'].map((type) => item(type));
  const [shirt, jeans] = clothes;
  assert.deepEqual(typesOf(completeOutfit([shirt, jeans], clothes, FROST)), ['coat', 'jeans', 'shirt', 'sneakers', 'sweater']);
  assert.deepEqual(typesOf(completeOutfit([shirt, jeans], clothes, { minC: 7, maxC: 11, rainChance: 0 })), ['coat', 'jeans', 'shirt', 'sneakers']);
  const without = clothes.filter(({ type }) => type !== 'sweater');
  assert.deepEqual(typesOf(completeOutfit([shirt, jeans], without, FROST)), ['coat', 'jeans', 'shirt', 'sneakers'], 'none is clean');
});

test('two pieces that were called a clash never meet again', () => {
  const [tee, shirt, jeans, chinos] = ['t-shirt', 'shirt', 'jeans', 'trousers'].map((type) => item(type));
  const banned = { ...tee, never: [jeans.id] };
  const mild = { minC: 15, maxC: 20, rainChance: 0 };
  const ids = (outfit) => outfit?.map(({ id }) => id);
  assert.deepEqual(bannedPairs([banned, shirt, jeans]), [[banned, jeans]]);
  assert.deepEqual(ids(completeOutfit([banned, jeans], [banned, shirt, jeans, chinos], mild)), [tee.id, chinos.id]);
  assert.deepEqual(ids(completeOutfit([jeans, banned], [jeans, shirt, banned], mild)), [jeans.id, shirt.id], 'also the other way around');
  assert.equal(completeOutfit([], [banned, jeans], mild), null, 'also with nothing else');
});

test('a fixed piece is always in the outfit', () => {
  const [tee, shirt, jeans, chinos] = ['t-shirt', 'shirt', 'jeans', 'trousers'].map((type) => item(type));
  const fixed = { ...shirt, fixed: true };
  const outfit = completeOutfit([tee, jeans], [fixed, tee, jeans, chinos], { minC: 15, maxC: 20, rainChance: 0 });
  assert.deepEqual(typesOf(outfit), ['jeans', 'shirt']);
  const fixedTee = { ...tee, fixed: true };
  assert.ok(completeOutfit([], [fixedTee, shirt, jeans], FROST).includes(fixedTee), 'also when long sleeves are warmer');
});

test('one piece keeps the style around it when something in that style goes with it', () => {
  const smart = (type, more) => item(type, { formality: 'smart-casual', ...more });
  const [coat, joggers] = [smart('coat', { example: 'long-coat', warmth: 'warm' }), item('joggers', { formality: 'very-casual' })];
  const clothes = [coat, joggers, item('hoodie'), smart('sweater'), smart('trousers', { example: 'dress-trousers' }), item('sneakers'), smart('shoes', { example: 'dress-shoes' }), smart('shirt')];
  const day = { weather: FROST, allowed: ['very-casual', 'casual', 'smart-casual'], today: '2027-01-10' };
  const around = (base, style) => typesOf(completeOutfit([], suitableAround(base, clothes, { ...day, style }), FROST));
  assert.ok(around(coat, 'sporty').includes('joggers'));
  assert.ok(!around(coat, 'sporty').includes('sweater'));
  assert.deepEqual(typesOf(suitableAround(clothes[4], clothes, { ...day, style: 'streetwear' })).filter((type) => ['hoodie', 'joggers'].includes(type)), [], 'no hoodie with dress trousers');
  assert.deepEqual(around(joggers, 'elegant').filter((type) => ['shoes', 'shirt', 'sweater'].includes(type)), [], 'nothing elegant goes with joggers');
});

test('a sweater is never worn under a hoodie', () => {
  const [hoodie, zip, jeans, tee] = [item('hoodie'), item('sweater', { example: 'quarter-zip' }), item('jeans'), item('t-shirt')];
  assert.deepEqual(dropClashes([hoodie, zip, jeans, tee]), [hoodie, jeans, tee]);
});

test('ironed clothes come first, but a creased shirt still beats the wrong one', () => {
  const day = { weather: { minC: 15, maxC: 20, rainChance: 0 }, allowed: ['smart-casual'], style: 'casual', today: '2027-04-10' };
  const creased = item('shirt', { formality: 'smart-casual', needsIroning: true, creased: true });
  const ironed = { ...creased, id: 'ironed', creased: false };
  assert.deepEqual(rankItems([creased, ironed], day).map(({ id }) => id), ['ironed', creased.id]);
  assert.equal(rankItems([item('tank-top', { formality: 'very-casual', warmth: 'light' }), creased], day)[0].id, creased.id);
});

test('a suit never goes under a blazer or vest, also when no other trousers are clean', () => {
  for (const type of ['blazer', 'vest', 'cardigan']) {
    const clothes = [item(type, { fixed: true }), item('shirt'), item('suit'), item('shoes')];
    assert.ok(!types(completeOutfit([], clothes, mild))?.includes('suit'), type);
  }
});
