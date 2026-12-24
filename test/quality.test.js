// Looks at the outfits themselves, the way a person would: right for the weather, the occasion and the style,
// also after many taps on "Not this". A complaint about an outfit belongs here as a new rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankItems, suitsDay } from '../app/core/scoring.js';
import { bottoms, completeOutfit, suitable, tops, withoutRejected } from '../app/core/outfits.js';
import { currentOption, lookOf, plainOutfit, readOutfits, rejectOption, shortlist } from '../app/core/suggestions.js';
import { OCCASIONS, STYLES } from '../app/core/vocabulary.js';
import { item } from './helpers.js';

const smart = (type, colour, more) => item(type, { colour, formality: 'smart-casual', ...more });
const light = { warmth: 'light' };
const cool = { seasons: ['autumn', 'winter'] };
const WARDROBE = [
  smart('trousers', 'black', { example: 'dress-trousers', lastWorn: '2026-07-01' }), smart('trousers', 'tan'), item('jeans', { colour: 'blue' }),
  item('joggers', { formality: 'very-casual' }), item('shorts', { colour: 'navy', ...light, seasons: ['summer'] }),
  smart('shirt', 'white', { formality: 'business-casual', ...light }), smart('polo', 'black', light), smart('polo', 'olive', light),
  smart('polo', 'cream', light), item('t-shirt', light), item('t-shirt', { colour: 'white', ...light }), item('top', { colour: 'white', ...light }),
  smart('sweater', 'black', cool), smart('sweater', 'grey', { warmth: 'warm', ...cool }), item('sweatshirt', { colour: 'burgundy' }), item('hoodie'),
  smart('coat', 'black', { example: 'long-coat', warmth: 'warm', ...cool }), item('coat', { example: 'puffer', warmth: 'warm', ...cool }),
  item('jacket', { ...light, seasons: ['spring', 'autumn'] }),
  smart('shoes', 'black', { formality: 'business-casual' }), item('sneakers', { colour: 'white' }), item('boots', { colour: 'brown', warmth: 'warm' }), smart('belt', 'black'),
];
const DAYS = {
  frost: { today: '2027-01-15', weather: { minC: -6, maxC: 0, rainChance: 0 } },
  'winter rain': { today: '2026-12-24', weather: { minC: 5, maxC: 7, rainChance: 64 } },
  autumn: { today: '2026-10-20', weather: { minC: 6, maxC: 14, rainChance: 30 } },
  spring: { today: '2027-04-20', weather: { minC: 9, maxC: 18, rainChance: 20 } },
  summer: { today: '2027-07-10', weather: { minC: 18, maxC: 29, rainChance: 10 } },
};
const TAPS = 12;

// Everything a person would call wrong about this outfit.
function wrong(outfit, { weather, occasion, style }) {
  const has = (...types) => outfit.some(({ type, example }) => types.includes(type) || types.includes(example));
  const average = (weather.minC + weather.maxC) / 2;
  return [
    average < 17 && has('shorts', 'sandals', 'tank-top') && 'bare in the cold',
    average < 15 && !has('shirt', 'top', 'sweater', 'sweatshirt', 'hoodie') && 'only short sleeves in the cold',
    weather.minC < 3 && !has('coat') && 'no warm coat in the frost',
    weather.maxC > 25 && has('coat', 'sweater', 'hoodie') && 'too warm in the heat',
    average > 14 && has('coat') && 'a winter coat on a mild day',
    average > 21 && outfit.some(({ warmth }) => warmth === 'warm') && 'something warm in the heat',
    occasion !== 'daily' && has('joggers', 'shorts') && 'too casual for the occasion',
    style === 'elegant' && has('jeans', 'sneakers', 'hoodie', 'sweatshirt', 'puffer', 't-shirt') && 'not elegant',
    style === 'sporty' && has('dress-trousers', 'shoes', 'shirt', 'long-coat') && 'not sporty',
    style === 'streetwear' && has('dress-trousers', 'shoes') && 'not streetwear',
    style === 'classic' && has('hoodie', 'joggers') && 'not classic',
  ].filter(Boolean);
}

// Calls check with every outfit in turn, each time after one more tap. pick makes the outfit from the clothes on offer.
function tapThrough(pick, check, wardrobe = WARDROBE) {
  for (const [name, { today, weather }] of Object.entries(DAYS)) {
    for (const [occasion, allowed] of Object.entries(OCCASIONS)) {
      for (const style of Object.keys(STYLES)) {
        const day = { weather, allowed, style, today };
        const fit = suitable(rankItems(wardrobe, day), day);
        let look = { options: [], rejected: [], seen: [] };
        const shown = [];
        for (let taps = 0; taps < TAPS; taps += 1) {
          const offered = shortlist(withoutRejected(fit, look.rejected, weather));
          const option = pick(offered, weather, look.seen);
          const where = `${name}, ${occasion}, ${style}, after ${taps} taps`;
          assert.ok(option, `${where}: an outfit`);
          look = { ...look, options: [option] };
          assert.equal(currentOption(look, wardrobe, fit, weather), option, `${where}: shown`);
          const outfit = option.ids.map((id) => wardrobe.find((one) => one.id === id));
          shown.push(lookOf(outfit));
          check(outfit, { ...day, occasion }, where, shown);
          const next = rejectOption(look, option, wardrobe, fit, weather);
          if (!next) break;
          look = next;
        }
      }
    }
  }
}

const describe = (outfit) => outfit.map(({ colour, type }) => `${colour} ${type}`).join(' + ');
const isRight = (outfit, day, where) => assert.deepEqual(wrong(outfit, day), [], `${where}: ${describe(outfit)}`);

test('every outfit suits the weather, the occasion and the style, however often it is turned down', () => {
  tapThrough(plainOutfit, isRight);
});

test('careless advice still ends in an outfit that suits the day', () => {
  // The same "random" picks on every run.
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const careless = (offered, weather) => {
    const picks = Array.from({ length: 1 + Math.floor(random() * 5) }, () => 1 + Math.floor(random() * offered.length));
    return readOutfits({ outfits: [{ items: picks }] }, offered, weather)[0];
  };
  for (let round = 0; round < 10; round += 1) tapThrough(careless, isRight);
});

test('"Not this" shows no outfit again before everything else had its turn', () => {
  const kinds = ['t-shirt', 'shirt', 'sweater', 'hoodie', 'jeans', 'trousers', 'joggers', 'sneakers', 'boots', 'coat'];
  const small = kinds.map((type) => WARDROBE.find((one) => one.type === type));
  for (const wardrobe of [WARDROBE, small]) {
    tapThrough(plainOutfit, (outfit, day, where, shown) => {
      const { weather, today } = day;
      const fit = suitable(rankItems(wardrobe, day), { ...day, today });
      // Every top with every pair of trousers.
      const pairs = tops(fit).length * bottoms(fit).length;
      const first = shown.slice(0, Math.min(pairs, TAPS));
      assert.equal(new Set(first).size, first.length, `${where}: ${describe(outfit)} again, ${weather.minC} degrees`);
      if (shown.length > 1) assert.notEqual(shown.at(-1), shown.at(-2), where);
    }, wardrobe);
  }
});

test('with nothing in the right style, clothes still suit the weather', () => {
  const casual = ['t-shirt', 'hoodie', 'jeans', 'joggers', 'shorts', 'sneakers'].map((type) => WARDROBE.find((one) => one.type === type));
  const types = ({ weather, today }) => suitable(casual, { weather, today, allowed: OCCASIONS['going out'], style: 'elegant' }).map(({ type }) => type);
  assert.ok(!types(DAYS.frost).includes('shorts'));
  assert.ok(!types(DAYS.summer).includes('hoodie'));
});

test('with little that suits, there is still an outfit', () => {
  const few = WARDROBE.filter(({ type }) => ['t-shirt', 'jeans', 'sneakers', 'hoodie'].includes(type));
  const day = { weather: DAYS.frost.weather, allowed: OCCASIONS.office, style: 'elegant', today: DAYS.frost.today };
  const outfit = completeOutfit([], suitable(rankItems(few, day), day), day.weather);
  assert.deepEqual(outfit.map(({ type }) => type).sort(), ['hoodie', 'jeans', 'sneakers']);
  assert.equal(suitsDay(few[0], { ...day, style: 'a style of my own', allowed: ['casual'] }), true);
});
