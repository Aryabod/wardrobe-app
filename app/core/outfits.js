// Adapted from Wardrowbe's body-slot rules (MIT, see NOTICE).
import { TYPES } from './vocabulary.js';
import { isCold, isHot, isRainy, formalityScore } from './scoring.js';

const REGIONS = ['upper', 'lower', 'feet'];
const COVERS = {
  base: ['upper'],
  layered: ['upper'],
  hoodie: ['upper'],
  bottom: ['lower'],
  suit: ['lower'],
  footwear: ['feet'],
};
const BLOCKS = {
  suit: ['bottom'],
};

const slotOf = (item) => TYPES[item.type].slot;
const covers = (item) => COVERS[slotOf(item)] ?? [];
// One hat and one scarf are fine together, two hats are not.
const blocks = (item) => (slotOf(item) === 'accessory' ? [item.type] : BLOCKS[slotOf(item)] ?? [slotOf(item)]);

const regionsOf = (items) => REGIONS.filter((region) => items.some((item) => covers(item).includes(region)));
const clashes = (item, outfit) => outfit.some((worn) => blocks(worn).some((slot) => blocks(item).includes(slot)));

// Keeps the first piece for each slot.
export function dropClashes(items) {
  return items.reduce((outfit, item) => (clashes(item, outfit) ? outfit : [...outfit, item]), []);
}

function fill(outfit, ranked, regions) {
  const result = [...outfit];
  for (const item of ranked) {
    const missing = regions.filter((region) => !regionsOf(result).includes(region));
    const adds = covers(item);
    if (adds.length && adds.every((region) => missing.includes(region)) && !clashes(item, result)) {
      result.push(item);
    }
  }
  return regions.every((region) => regionsOf(result).includes(region)) ? result : null;
}

// Makes picks wearable: removes clashes, adds missing pieces, and an outer layer for cold or rain.
// With no picks it builds an outfit from the ranking alone. Returns null if nothing complete is possible.
export function completeOutfit(picks, ranked, weather) {
  const start = dropClashes(picks);
  // Parts of the body no item can dress yet (say, no shoes added) are not required.
  const regions = regionsOf([...start, ...ranked]);
  if (!regions.includes('upper') || !regions.includes('lower')) return null;
  const outfit = fill(start, ranked, regions);
  if (!outfit) return null;
  if (isCold(weather) || isRainy(weather)) {
    const layer = ranked.find((item) => slotOf(item) === 'outer' && !clashes(item, outfit)
      && !(isHot(weather) && item.warmth === 'warm'));
    if (layer) outfit.push(layer);
  }
  return outfit;
}

// "Not this" rejects what defines the look. Shoes, coats and accessories can come back.
export const mainPieces = (outfit) => outfit.filter((item) => ['upper', 'lower'].some((r) => covers(item).includes(r)));

// Leaves out rejected items, unless that would leave nothing to wear on part of the body.
export function withoutRejected(items, rejectedIds) {
  const kept = items.filter((item) => !rejectedIds.includes(item.id));
  const lost = regionsOf(items).filter((region) => !regionsOf(kept).includes(region));
  return items.filter((item) => kept.includes(item) || covers(item).some((region) => lost.includes(region)));
}

// Leaves out what is far too casual or too formal, unless nothing else covers that part of the body.
// Outer layers stay: being warm matters more.
export const suitable = (items, allowed) => withoutRejected(items, items
  .filter((item) => formalityScore(item, allowed) < 0.5 && slotOf(item) !== 'outer')
  .map((item) => item.id));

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
