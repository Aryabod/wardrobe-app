// Adapted from Wardrowbe's item scorer (MIT, see NOTICE), using a warmth tag instead of materials.
import { TYPES, FORMALITY, SEASONS } from './vocabulary.js';
import { daysBetween, season } from './dates.js';

const COLD = 10;
const HOT = 25;
const WIDE_SWING = 8;
const RAIN_LIKELY = 50;
const REPEAT_DAYS = 7;

export const COLD_EXPOSED = ['shorts', 'tank-top', 'sandals'];
const RAIN_LAYERS = ['jacket', 'coat', 'hoodie', 'poncho'];
const REMOVABLE = ['mid', 'hoodie', 'outer'];

const FIT = {
  cold: { light: 0.7, medium: 0.85, warm: 1 },
  mild: { light: 1, medium: 1, warm: 1 },
  hot: { light: 1, medium: 0.8, warm: 0.05 },
};

export const isRainy = (weather) => weather.rainChance > RAIN_LIKELY;
export const isCold = (weather) => weather.minC < COLD;
export const isHot = (weather) => weather.maxC > HOT;

function tempFit(item, temp) {
  if (temp < COLD) return COLD_EXPOSED.includes(item.type) ? 0.05 : FIT.cold[item.warmth];
  return FIT[temp > HOT ? 'hot' : 'mild'][item.warmth];
}

export function weatherScore(item, weather) {
  const { minC, maxC } = weather;
  let score;
  if (maxC - minC >= WIDE_SWING) {
    let warmest = tempFit(item, maxC);
    // A lighter layer can come off when it warms up.
    if (REMOVABLE.includes(TYPES[item.type].slot) && item.warmth !== 'warm') warmest = Math.max(warmest, 0.6);
    score = (tempFit(item, minC) + warmest) / 2;
  } else {
    score = tempFit(item, (minC + maxC) / 2);
  }
  return isRainy(weather) && RAIN_LAYERS.includes(item.type) ? Math.min(1, score + 0.1) : score;
}

// allowed: the formality levels that suit the occasion.
export function formalityScore(item, allowed) {
  const level = FORMALITY.indexOf(item.formality);
  const distance = Math.min(...allowed.map((f) => Math.abs(level - FORMALITY.indexOf(f))));
  return [1, 0.5][distance] ?? 0.15;
}

// One level off is still fine to wear.
export const suitsOccasion = (item, allowed) => formalityScore(item, allowed) >= 0.5;

export function seasonScore(item, today, weather) {
  const { seasons = [] } = item;
  const now = season(today);
  if (!seasons.length || seasons.includes(now)) return 1;
  const average = (weather.minC + weather.maxC) / 2;
  if (average >= HOT && seasons.includes('summer')) return 1;
  if (average <= COLD && seasons.includes('winter')) return 1;
  const i = SEASONS.indexOf(now);
  const neighbours = [SEASONS[(i + 1) % 4], SEASONS[(i + 3) % 4]];
  return seasons.some((s) => neighbours.includes(s)) ? 0.6 : 0.2;
}

export function recencyScore(item, today) {
  if (!item.lastWorn) return 1;
  const days = Math.max(0, daysBetween(item.lastWorn, today));
  return Math.min(1, 0.1 + 0.9 * (days / REPEAT_DAYS));
}

export function scoreItem(item, { weather, allowed, today }) {
  return weatherScore(item, weather)
    * formalityScore(item, allowed)
    * seasonScore(item, today, weather)
    * recencyScore(item, today);
}

// Whether an item suits the occasion and today's weather well enough to wear.
export const suitsDay = (item, { weather, allowed }) => suitsOccasion(item, allowed) && weatherScore(item, weather) >= 0.5;

// Best first; ties go to the item not worn for longest.
export function rankItems(items, context) {
  return items
    .map((item) => ({ item, score: scoreItem(item, context) }))
    .sort((a, b) => b.score - a.score || (a.item.lastWorn ?? '').localeCompare(b.item.lastWorn ?? ''))
    .map(({ item }) => item);
}
