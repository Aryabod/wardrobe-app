import { TYPES, SEASONS } from './vocabulary.js';
import { COLD_EXPOSED, suitsOccasion } from './scoring.js';

const KINDS = {
  top: { slots: ['base', 'layered', 'hoodie'], want: 3 },
  bottom: { slots: ['bottom', 'suit'], want: 2 },
  shoes: { slots: ['footwear'], want: 1 },
};
const LAYER_SEASONS = ['autumn', 'winter', 'spring'];

const suits = (item, season) => !item.seasons?.length || item.seasons.includes(season)
  // In winter, spring and autumn clothes are worn under something warm.
  || (season === 'winter' && !COLD_EXPOSED.includes(item.type) && item.seasons.some((s) => s !== 'summer'));

// Where washing helps: for each kind and occasion with at most one clean piece left and more in the laundry.
export function runningLow(clean, dirty, occasions, season) {
  return ['top', 'bottom'].flatMap((kind) => {
    const count = (items, allowed) => items.filter((item) => suits(item, season)
      && KINDS[kind].slots.includes(TYPES[item.type].slot) && suitsOccasion(item, allowed)).length;
    return Object.entries(occasions)
      .filter(([, allowed]) => count(dirty, allowed))
      .map(([occasion, allowed]) => ({ kind, occasion, left: count(clean, allowed) }))
      .filter(({ left }) => left < 2);
  }).sort((a, b) => a.left - b.left);
}

// What the wardrobe lacks for one season, most lacking first. Counts every item, clean or not.
export function wardrobeGaps(items, occasions, season) {
  if (!SEASONS.includes(season)) throw new Error(`Unknown season: ${season}`);
  const inSeason = items.filter((item) => suits(item, season));
  const count = (slots, test) => inSeason.filter((item) => slots.includes(TYPES[item.type].slot) && test(item)).length;

  const rows = Object.entries(occasions).flatMap(([occasion, allowed]) =>
    Object.entries(KINDS).map(([kind, { slots, want }]) => ({
      kind, occasion, want, have: count(slots, (item) => allowed.includes(item.formality)),
    })));
  if (LAYER_SEASONS.includes(season)) {
    const warmEnough = (item) => season !== 'winter' || item.warmth === 'warm';
    rows.push({ kind: 'outer layer', occasion: null, want: 1, have: count(['outer'], warmEnough) });
  }
  return rows
    .filter((row) => row.have < row.want)
    .sort((a, b) => a.have / a.want - b.have / b.want);
}
