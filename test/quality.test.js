// Looks at the outfits themselves, the way a person would: right for the weather, the occasion and the style,
// also after many taps on "Not this". A complaint about an outfit belongs here as a new rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankItems, suitsDay } from '../app/core/scoring.js';
import { bottoms, completeOutfit, goTogether, suitable, tops, withoutRejected } from '../app/core/outfits.js';
import { currentOption, lookOf, plainOutfit, readOutfits, rejectOption, shortlist } from '../app/core/suggestions.js';
import { OCCASIONS, STYLES, TYPES } from '../app/core/vocabulary.js';
import { EXAMPLES, kindOf } from '../app/core/examples.js';
import { item } from './helpers.js';

// What belongs to each style, in the order of STYLES: + yes, . acceptable, - wrong. Judged in two separate reviews
// that had not seen the rules of the app, one of them from menswear guides. Where one of them said wrong, it is wrong.
const VERDICTS = {
  't-shirt': '+.+++.', shirt: '+++-.+', 'short-sleeve-shirt': '+..-+.', polo: '+++..+', top: '+.+++.', 'tank-top': '.--+.-',
  sweater: '+++-.+', 'quarter-zip': '+++--+', sweatshirt: '+-+++-', hoodie: '+-.++-', cardigan: '++.-.+', vest: '.+.--+', blazer: '-++--+',
  suit: '-+.--+', tie: '-+---+', bomber: '+.+.+-', 'leather-jacket': '+..-+-', 'denim-jacket': '+-.-+-', jacket: '+..++-',
  'long-coat': '.++-.+', puffer: '+-.++-', poncho: '------', jeans: '+++-+-', trousers: '+++-.+', 'dress-trousers': '-++-.+',
  joggers: '.--++-', shorts: '+..++-', overalls: '.---+-', 'dress-shoes': '-+.--+', loafers: '.++-.+', sneakers: '+.+++.', boots: '+++-++',
  sandals: '.---.-', beanie: '+.+++-', cap: '+-.++-', scarf: '+++-.+', belt: '+++-.+', watch: '+++..+', gloves: '.+...+', bag: '+++++.',
};
// No pictures of their own. The photo of a coat, shoes or a hat does not always tell which kind it is.
const UNKNOWN = ['coat', 'shoes', 'hat', 'socks', 'accessory'];
// The one place where the app differs: pleated trousers with a t-shirt and sneakers are fine on a casual day.
const verdictOf = (kind, style) => (kind === 'dress-trousers' && style === 'casual' ? '.' : VERDICTS[kind]?.[Object.keys(STYLES).indexOf(style)]);

const smart = (type, colour, more) => item(type, { colour, formality: 'smart-casual', ...more });
const light = { warmth: 'light' };
const warm = { warmth: 'warm' };
const cool = { seasons: ['autumn', 'winter'] };
const slack = { formality: 'very-casual' };
const WARDROBE = [
  smart('trousers', 'black', { example: 'dress-trousers', lastWorn: '2026-07-01' }), smart('trousers', 'tan'), item('jeans', { colour: 'blue' }),
  item('joggers', slack), item('shorts', { colour: 'navy', ...light, seasons: ['summer'] }), item('overalls'),
  smart('shirt', 'white', { formality: 'business-casual', ...light }), smart('shirt', 'blue', { example: 'short-sleeve-shirt', ...light }),
  smart('polo', 'black', light), smart('polo', 'olive', light), smart('polo', 'cream', light), smart('polo', 'yellow', light),
  item('t-shirt', light), item('t-shirt', { colour: 'white', ...light }), item('top', { colour: 'white', ...light }), item('tank-top', { ...light, ...slack }),
  item('t-shirt', { name: 'Club home jersey', colour: 'blue', colour2: 'red', pattern: 'stripes', ...light, ...slack }),
  smart('sweater', 'black', cool), smart('sweater', 'grey', { ...warm, ...cool }), smart('sweater', 'navy', { example: 'quarter-zip' }),
  item('sweatshirt', { colour: 'burgundy', example: 'quarter-zip' }), item('sweatshirt', { colour: 'grey' }), item('hoodie'), smart('cardigan', 'navy'), smart('vest', 'grey'),
  smart('blazer', 'navy', { formality: 'business-casual' }),
  smart('coat', 'black', { example: 'long-coat', ...warm, ...cool }), item('coat', { example: 'puffer', ...warm, ...cool }),
  item('jacket', { ...light, seasons: ['spring', 'autumn'] }), ...['bomber', 'leather-jacket', 'denim-jacket'].map((example) => item('jacket', { example })),
  smart('shoes', 'black', { example: 'dress-shoes', formality: 'business-casual' }), smart('shoes', 'brown', { example: 'loafers' }),
  item('sneakers', { colour: 'white' }), item('sneakers', { colour: 'brown' }), item('boots', { colour: 'brown', ...warm }), item('sandals', { ...light, ...slack }),
  smart('belt', 'black'), smart('tie', 'navy'), item('scarf', { colour: 'grey', ...warm, ...cool }), item('watch', { colour: 'silver' }),
  ...['beanie', 'cap'].map((example) => item('hat', { example })), item('bag'), item('accessory', { example: 'gloves', ...warm, ...cool }),
];
const DAYS = {
  frost: { today: '2027-01-15', weather: { minC: -6, maxC: 0, rainChance: 0 } },
  'winter rain': { today: '2026-12-24', weather: { minC: 5, maxC: 7, rainChance: 64 } },
  autumn: { today: '2026-10-20', weather: { minC: 6, maxC: 14, rainChance: 30 } },
  spring: { today: '2027-04-20', weather: { minC: 9, maxC: 18, rainChance: 20 } },
  summer: { today: '2027-07-10', weather: { minC: 18, maxC: 29, rainChance: 10 } },
};
const TAPS = 12;

// Joggers do not go to the office, so jeans are the closest to sporty there.
const onlyChoice = ({ type }, occasion, style) => style === 'sporty' && occasion !== 'daily' && type === 'jeans';

// Everything a person would call wrong about this outfit.
function wrong(outfit, { weather, occasion, style }) {
  const has = (...types) => outfit.some(({ type, example }) => types.includes(type) || types.includes(example));
  const average = (weather.minC + weather.maxC) / 2;
  return [
    average < 17 && has('shorts', 'sandals', 'tank-top') && 'bare in the cold',
    average < 15 && !has('shirt', 'top', 'sweater', 'sweatshirt', 'hoodie', 'cardigan', 'blazer') && 'only short sleeves in the cold',
    average < 8 && !has('sweater', 'sweatshirt', 'hoodie', 'cardigan', 'vest', 'blazer') && 'nothing warm under the coat',
    weather.minC < 3 && !has('coat') && 'no warm coat in the frost',
    weather.maxC > 25 && has('coat', 'sweater', 'hoodie') && 'too warm in the heat',
    average > 14 && has('coat') && 'a winter coat on a mild day',
    average > 21 && outfit.some(({ warmth }) => warmth === 'warm') && 'something warm in the heat',
    has('polo') && has('quarter-zip', 'hoodie') && 'two collars',
    has('joggers') && has('shirt', 'sweater', 'quarter-zip', 'cardigan', 'blazer', 'shoes') && 'joggers with something smart',
    has('dress-trousers') && has('hoodie', 'tank-top') && 'pleated trousers with a hoodie',
    has('dress-shoes') && has('jeans', 'shorts') && 'dress shoes with jeans',
    style === 'sporty' && average < 21 && !has('joggers', 'shorts', 'hoodie', 'sweatshirt') && !outfit.some(({ name }) => name) && 'nothing sporty in it',
    ['classic', 'minimalist'].includes(style) && outfit.some(({ type, colour }) => type === 'sneakers' && colour === 'brown') && `basketball sneakers are not ${style}`,
    has('tie') && !outfit.some((one) => kindOf(one) === 'shirt') && 'a tie without a button-up',
    occasion !== 'daily' && has('joggers', 'shorts', 'overalls', 'tank-top', 'sandals') && 'too casual for the occasion',
    ...outfit.filter((one) => verdictOf(kindOf(one), style) === '-' && !onlyChoice(one, occasion, style)).map((one) => `${kindOf(one)} is not ${style}`),
    ['classic', 'minimalist', 'elegant'].includes(style) && outfit.some(({ name }) => name) && `a football jersey is not ${style}`,
    ['minimalist', 'elegant'].includes(style) && outfit.some(({ colour }) => colour === 'yellow') && `yellow is not ${style}`,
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

test('every kind of clothing has a place in the rules, and nothing wrong counts as part of a style', () => {
  const kinds = new Set([...Object.keys(TYPES), ...Object.values(EXAMPLES).filter((names) => names.length > 1).flat().filter(Boolean)]);
  // A new kind has to be judged first, or it would show up in no style at all.
  assert.deepEqual([...kinds].filter((kind) => !VERDICTS[kind] && !UNKNOWN.includes(kind)), []);
  for (const [style, { wears, fine }] of Object.entries(STYLES)) {
    assert.deepEqual([...wears, ...fine].filter((kind) => !kinds.has(kind)), [], `${style}: unknown kinds`);
    assert.deepEqual(wears.filter((kind) => verdictOf(kind, style) === '-'), [], `${style}: wrong`);
    assert.deepEqual(Object.keys(VERDICTS).filter((kind) => verdictOf(kind, style) === '+' && ![...wears, ...fine].includes(kind)), [], `${style}: forgotten`);
  }
});

test('every outfit suits the weather, the occasion and the style, however often it is turned down', () => {
  tapThrough(plainOutfit, isRight);
});

test('careless advice still ends in an outfit that suits the day', () => {
  // The same "random" picks on every run.
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const careless = (offered, weather, seen) => {
    const picks = Array.from({ length: 1 + Math.floor(random() * 5) }, () => 1 + Math.floor(random() * offered.length));
    // Like the app: advice that cannot be worn is left out.
    return readOutfits({ outfits: [{ items: picks }] }, offered, weather)[0] ?? plainOutfit(offered, weather, seen);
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
      // Every top with every pair of trousers it goes with.
      const pairs = tops(fit).flatMap((top) => bottoms(fit).filter((bottom) => goTogether([top, bottom]))).length;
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
