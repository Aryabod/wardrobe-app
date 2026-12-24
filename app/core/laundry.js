import { TYPES } from './vocabulary.js';

// Item override first, then the setting for its type, then the default. null = never washed.
export function wearLimit(item, limits = {}) {
  if (item.wearLimit !== undefined) return item.wearLimit;
  if (limits[item.type] !== undefined) return limits[item.type];
  return TYPES[item.type].limit;
}

export function inLaundry(item, limits) {
  const limit = wearLimit(item, limits);
  return limit !== null && (item.wears ?? 0) >= limit;
}

export function wear(item, today) {
  // Logging the same day twice counts once, unless the item was washed in between.
  if (item.lastWorn === today && item.wears > 0) return item;
  return {
    ...item,
    wears: (item.wears ?? 0) + 1,
    totalWears: (item.totalWears ?? 0) + 1,
    lastWorn: today,
  };
}

// Puts back how an item was before it was worn today. A wash since then stays, and so do wears after it.
export function unwear(item, { wears, totalWears, lastWorn, washedOn }, today) {
  const washedSince = item.washedOn === today && washedOn !== today;
  return item.lastWorn === today && item.wears > 0 && !washedSince ? { ...item, wears, totalWears, lastWorn } : item;
}

// Back from the laundry without a wash, good for one more wear.
export const rewear = (item, limits) => (inLaundry(item, limits) ? { ...item, wears: wearLimit(item, limits) - 1 } : item);

export const wash = (item, today) => ({ ...item, wears: 0, washedOn: today });
