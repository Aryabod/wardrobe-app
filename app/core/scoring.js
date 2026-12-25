// Adapted from Wardrowbe's item scorer (MIT, see NOTICE), using a warmth tag instead of materials.
import { TYPES, FORMALITY, QUIET, SEASONS, STYLES } from './vocabulary.js';
import { daysBetween, season } from './dates.js';
import { kindOf } from './examples.js';
import { isCreased } from './ironing.js';

const COLD = 10;
const HOT = 25;
// Averages for the whole day.
const CHILLY = 15;
const BARE = 17;
const MILD = 14;
const LAYERS = 8;
const FREEZING = 5;
const TOO_WARM = 21;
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
// Too cold for short sleeves under a coat.
export const isChilly = (weather) => (weather.minC + weather.maxC) / 2 < CHILLY;
// Too cold for only a shirt under a coat.
export const needsLayer = (weather) => (weather.minC + weather.maxC) / 2 < LAYERS;
export const isHot = (weather) => weather.maxC > HOT;

function tempFit(item, temp) {
  if (temp < COLD) return FIT.cold[item.warmth];
  return FIT[temp > HOT ? 'hot' : 'mild'][item.warmth];
}

export function weatherScore(item, weather) {
  const { minC, maxC } = weather;
  const average = (minC + maxC) / 2;
  if (COLD_EXPOSED.includes(item.type) && average < BARE) return 0.05;
  // Too warm once it is mild, too thin in the frost.
  if (TYPES[item.type].slot === 'outer') {
    const { warmth } = item;
    if (warmth === 'warm' ? average > MILD : average < (warmth === 'light' ? FREEZING : 0)) return 0.3;
  }
  const knit = ['layered', 'hoodie'].includes(TYPES[item.type].slot) && item.warmth !== 'light';
  if (average > TOO_WARM && (knit || item.warmth === 'warm')) return 0.3;
  let score;
  if (maxC - minC >= WIDE_SWING) {
    let warmest = tempFit(item, maxC);
    // A lighter layer can come off when it warms up.
    if (REMOVABLE.includes(TYPES[item.type].slot) && item.warmth !== 'warm') warmest = Math.max(warmest, 0.6);
    score = (tempFit(item, minC) + warmest) / 2;
  } else {
    score = tempFit(item, average);
  }
  return isRainy(weather) && RAIN_LAYERS.includes(item.type) ? Math.min(1, score + 0.1) : score;
}

// allowed: the formality levels that suit the occasion.
export function formalityScore(item, allowed) {
  const level = FORMALITY.indexOf(item.formality);
  const distance = Math.min(...allowed.map((f) => Math.abs(level - FORMALITY.indexOf(f))));
  return [1, 0.5][distance] ?? 0.15;
}

// One level off is still fine to wear, except for clothes that look casual however smart the rest is.
const SLACK = ['joggers', 'shorts', 'overalls', 'tank-top', 'sandals'];
export const suitsOccasion = (item, allowed) => formalityScore(item, allowed) >= (SLACK.includes(item.type) ? 1 : 0.5);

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
  // A coat is worn day after day. A thin jacket instead would be too cold.
  if (!item.lastWorn || TYPES[item.type].slot === 'outer') return 1;
  const days = Math.max(0, daysBetween(item.lastWorn, today));
  return Math.min(1, 0.1 + 0.9 * (days / REPEAT_DAYS));
}

export function scoreItem(item, { weather, allowed, today }) {
  return weatherScore(item, weather)
    * formalityScore(item, allowed)
    * seasonScore(item, today, weather)
    * recencyScore(item, today)
    // Ironed clothes first, but a creased shirt is better than none.
    * (isCreased(item, today) ? 0.6 : 1);
}

// Styles added by hand have no rules, so everything suits them.
const isFine = (item, { wears, fine }) => [...wears, ...fine].includes(kindOf(item));
const suitsStyle = (item, { wears, least, plain, neat, loud = [] }) => wears.includes(kindOf(item)) && !(plain && item.pattern)
  && (TYPES[item.type].slot === 'accessory' || !loud.includes(item.colour))
  && !(neat && item.type === 'sneakers' && (item.colour2 || !QUIET.includes(item.colour)))
  && (!least || FORMALITY.indexOf(item.formality) >= FORMALITY.indexOf(least));

// What an item has to suit to be worn, the most important first.
export const DAY_RULES = [
  (item, { weather }) => weatherScore(item, weather) >= 0.5,
  (item, { allowed }) => suitsOccasion(item, allowed),
  (item, { style }) => !STYLES[style] || isFine(item, STYLES[style]),
  (item, { style }) => !STYLES[style] || suitsStyle(item, STYLES[style]),
];
export const suitsDay = (item, day) => DAY_RULES.every((suits) => suits(item, day));

// Best first; ties go to the item not worn for longest.
export function rankItems(items, context) {
  return items
    .map((item) => ({ item, score: scoreItem(item, context) }))
    .sort((a, b) => b.score - a.score || (a.item.lastWorn ?? '').localeCompare(b.item.lastWorn ?? ''))
    .map(({ item }) => item);
}
