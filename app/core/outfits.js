// Adapted from Wardrowbe's body-slot rules (MIT, see NOTICE).
import { QUIET, STYLES, TYPES } from './vocabulary.js';
import { kindOf } from './examples.js';
import { DAY_RULES, isChilly, isCold, isHot, isRainy, needsLayer } from './scoring.js';

const REGIONS = ['upper', 'lower', 'feet'];
const COVERS = {
  base: ['upper'],
  layered: ['upper'],
  hoodie: ['upper'],
  bottom: ['lower'],
  suit: ['lower'],
  footwear: ['feet'],
};
const LONG_SLEEVES = ['shirt', 'top', 'sweater', 'sweatshirt', 'hoodie', 'cardigan', 'blazer'];
const WARM_LAYERS = ['layered', 'hoodie', 'mid'];
const isLayer = (item) => WARM_LAYERS.includes(slotOf(item));
const BLOCKS = {
  // It comes with a jacket.
  suit: ['bottom', 'mid'],
  // Two warm knits on top of each other are too bulky.
  layered: ['layered', 'hoodie'],
  hoodie: ['layered', 'hoodie'],
};

const slotOf = (item) => TYPES[item.type].slot;
const covers = (item) => COVERS[slotOf(item)] ?? [];
// One hat and one scarf are fine together, two hats are not.
const blocks = (item) => (slotOf(item) === 'accessory' ? [item.type] : BLOCKS[slotOf(item)] ?? [slotOf(item)]);

const regionsOf = (items) => REGIONS.filter((region) => items.some((item) => covers(item).includes(region)));
const longSleeved = (item) => LONG_SLEEVES.includes(item.type) && item.example !== 'short-sleeve-shirt';
// Two pieces he never wants to see together. It is saved with one of them.
const banned = (a, b) => Boolean(a.never?.includes(b.id) || b.never?.includes(a.id));
export const bannedPairs = (items) => items.flatMap((a, i) => items.slice(i + 1).filter((b) => banned(a, b)).map((b) => [a, b]));
const clashes = (item, outfit) => outfit.some((worn) => banned(worn, item) || blocks(worn).some((slot) => blocks(item).includes(slot)));

// Fine on their own, wrong together: two collars, or sports clothes with smart ones.
const NEVER = {
  polo: ['quarter-zip', 'hoodie'],
  joggers: ['shirt', 'short-sleeve-shirt', 'sweater', 'quarter-zip', 'cardigan', 'vest', 'blazer', 'shoes', 'dress-shoes', 'loafers'],
  'dress-trousers': ['hoodie', 'tank-top', 'sandals'],
  'dress-shoes': ['jeans', 'shorts'],
  suit: ['sneakers', 'sandals'],
};
const never = (a, b) => NEVER[kindOf(a)]?.includes(kindOf(b));
const goesWith = (item, outfit) => !clashes(item, outfit) && !outfit.some((worn) => never(worn, item) || never(item, worn));

// Keeps the first piece for each slot, and what goes with the pieces before it.
export function dropClashes(items, fits = goesWith) {
  return items.reduce((outfit, item) => (fits(item, outfit) ? [...outfit, item] : outfit), []);
}

export const goTogether = (outfit) => dropClashes(outfit).length === outfit.length;

function fill(outfit, ranked, regions) {
  const result = [...outfit];
  // Shoes last, so they follow the clothes. What goes with the rest first, but a strange pair is still better than no trousers.
  const isShoe = (item) => slotOf(item) === 'footwear';
  const inTurn = [...ranked.filter((item) => !isShoe(item)), ...ranked.filter(isShoe)];
  for (const fits of [goesWith, (item, worn) => !clashes(item, worn)]) {
    for (const item of inTurn) {
      const missing = regions.filter((region) => !regionsOf(result).includes(region));
      const adds = covers(item);
      if (adds.length && adds.every((region) => missing.includes(region)) && fits(item, result)) result.push(item);
    }
  }
  return regions.every((region) => regionsOf(result).includes(region)) ? result : null;
}

// Too cold for what is worn: nothing warm between the shirt and the coat.
export const isThin = (outfit, weather) => needsLayer(weather) && !outfit.some((item) => isLayer(item) || slotOf(item) === 'suit');

// Makes picks wearable: removes clashes, adds missing pieces, a warm layer below 8 degrees, and an outer layer for cold or rain.
// With no picks it builds an outfit from the ranking alone. A piece marked as fixed is always in it. Returns null if nothing complete is possible.
export function completeOutfit(picks, ranked, weather) {
  // With nothing to choose from, only what cannot be worn together is left out.
  const fixed = ranked.filter((item) => item.fixed);
  const start = dropClashes([...fixed, ...picks.filter((item) => !fixed.includes(item))], ranked.length ? goesWith : (item, worn) => !clashes(item, worn));
  // Parts of the body no item can dress yet (say, no shoes added) are not required.
  const regions = regionsOf([...start, ...ranked]);
  if (!regions.includes('upper') || !regions.includes('lower')) return null;
  const outfit = fill(start, ranked, regions);
  if (!outfit) return null;
  if (isChilly(weather) && !outfit.some(longSleeved)) {
    const warm = ranked.filter(longSleeved);
    const without = (piece) => outfit.filter((worn) => worn !== piece);
    // Without a sweater that goes over it, something with long sleeves takes the place of the short-sleeved piece or the vest.
    const swaps = warm.flatMap((item) => outfit.filter((piece) => !piece.fixed).map((piece) => ({ item, piece })))
      .find(({ item, piece }) => goesWith(item, without(piece)) && covers(piece).every((region) => covers(item).includes(region)));
    const over = warm.find((item) => goesWith(item, outfit)) ?? (swaps ? null : warm.find((item) => !clashes(item, outfit)));
    if (over) outfit.push(over);
    else if (swaps) outfit.splice(outfit.indexOf(swaps.piece), 1, swaps.item);
  }
  if (isThin(outfit, weather)) {
    const layers = ranked.filter((item) => isLayer(item) && goesWith(item, outfit));
    // Added without looking at the rest, so a colour that goes with everything comes first.
    const layer = layers.find(({ colour }) => QUIET.includes(colour)) ?? layers[0];
    if (layer) outfit.push(layer);
  }
  if (isCold(weather) || isRainy(weather)) {
    const layer = ranked.find((item) => slotOf(item) === 'outer' && !clashes(item, outfit)
      && !(isHot(weather) && item.warmth === 'warm'));
    if (layer) outfit.push(layer);
  }
  return outfit;
}

// "Not this" rejects what defines the look. Shoes, coats and accessories can come back.
export const mainPieces = (outfit) => [...tops(outfit), ...bottoms(outfit)];

// The same, by part of the body.
export const tops = (items) => items.filter((item) => covers(item).includes('upper'));
export const bottoms = (items) => items.filter((item) => covers(item).includes('lower'));

// Leaves out items, unless that would leave nothing to wear on part of the body, or no long sleeves in the cold.
function without(items, rejectedIds, weather = {}) {
  const kept = items.filter((item) => !rejectedIds.includes(item.id));
  const lost = regionsOf(items).filter((region) => !regionsOf(kept).includes(region));
  const bare = isChilly(weather) && !kept.some(longSleeved);
  return items.filter((item) => kept.includes(item) || (bare && longSleeved(item)) || covers(item).some((region) => lost.includes(region)));
}

// The same for what was turned down. When it is too cold for only a shirt under a coat, warm layers come back for trousers that go with no other.
export function withoutRejected(items, rejectedIds, weather = {}) {
  const kept = without(items, rejectedIds, weather);
  if (!needsLayer(weather)) return kept;
  const goesOver = (item, bottom) => isLayer(item) && goesWith(item, [bottom]);
  const cold = bottoms(kept).filter((bottom) => !kept.some((item) => goesOver(item, bottom)));
  return items.filter((item) => kept.includes(item) || cold.some((bottom) => goesOver(item, bottom)));
}

// Leaves out what does not suit the day, unless nothing else covers that part of the body. One rule after the other,
// so with nothing in the right style, the clothes still suit the weather.
// Outer layers stay until another one suits better, because being warm matters more. When it is not cold, too warm is wrong too.
export function suitable(items, day) {
  const isOuter = (item) => slotOf(item) === 'outer';
  const fit = DAY_RULES.reduce((left, suits, i) => {
    const noCoat = isHot(day.weather) || (i === 0 && !isCold(day.weather)) || left.some((item) => isOuter(item) && suits(item, day));
    return without(left, left.filter((item) => !suits(item, day) && (noCoat || !isOuter(item))).map(({ id }) => id), day.weather);
  }, items);
  const { needs } = STYLES[day.style] ?? {};
  const isJersey = (item) => item.name && slotOf(item) === 'base';
  const lacks = (item) => !needs.includes(kindOf(item)) && !isJersey(item);
  // Jeans say nothing sporty, so then the top has to.
  return needs && bottoms(fit).every(lacks) ? without(fit, tops(fit).filter(lacks).map(({ id }) => id), day.weather) : fit;
}

// The same around one piece, which comes first and stays. The style is kept, unless nothing in that style goes with the piece.
export function suitableAround(base, items, day) {
  const around = (style) => {
    const list = [{ ...base, fixed: true }, ...suitable(items, { ...day, style }).filter(({ id }) => id !== base.id)];
    // What never goes with it would only lead to outfits that cannot be worn.
    return without(list, list.slice(1).filter((item) => !goesWith(item, [base])).map(({ id }) => id), day.weather);
  };
  const inStyle = around(day.style);
  const outfit = completeOutfit([], inStyle, day.weather);
  return outfit && goTogether(outfit) ? inStyle : around(null);
}

const ORDER = ['base', 'layered', 'hoodie', 'bottom', 'suit', 'mid', 'outer', 'footwear'];
const place = (item) => (ORDER.indexOf(slotOf(item)) + ORDER.length + 1) % (ORDER.length + 1);

// Whether an item can take the place of one piece while the rest of the outfit stays.
export function fitsInstead(item, piece, outfit) {
  const rest = outfit.filter(({ id }) => id !== piece.id);
  if (clashes(item, rest)) return false;
  const [region] = covers(piece);
  if (region !== 'upper') return region ? covers(item).includes(region) : slotOf(item) === slotOf(piece);
  const knit = (one) => ['layered', 'hoodie'].includes(slotOf(one));
  return covers(item).includes('upper')
    // A shirt stays under a sweater. Alone, either can replace the other.
    && (knit(item) === knit(piece) || !regionsOf(rest).includes('upper'));
}

// Main pieces first, small things last.
export const inOrder = (outfit) => [...outfit].sort((a, b) => place(a) - place(b));

// Where each piece goes when an outfit is laid out flat: left, top, width and height in percent.
// Upper body on top, trousers below in the middle, small things on the left and shoes on the right.
export function layOut(outfit) {
  const has = (item, region) => covers(item).includes(region);
  const lower = outfit.filter((item) => has(item, 'lower'));
  const shoes = outfit.filter((item) => has(item, 'feet'));
  const small = outfit.filter((item) => ['accessory', 'socks'].includes(slotOf(item)));
  const upper = outfit.filter((item) => ![...lower, ...shoes, ...small].includes(item))
    .sort((a, b) => place(b) - place(a));
  const width = upper.length === 1 ? 52 : 100 / upper.length;
  const spots = new Map();
  upper.forEach((item, i) => spots.set(item, [upper.length === 1 ? 24 : i * width, 0, width, 52]));
  lower.forEach((item) => spots.set(item, [31, 40, 38, 60]));
  shoes.forEach((item) => spots.set(item, [70, 64, 29, 34]));
  small.forEach((item, i) => spots.set(item, [1, 60 + (i * 39) / small.length, 29, 39 / small.length - 2]));
  return outfit.map((item) => spots.get(item));
}
