import { addDays } from './dates.js';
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

// today: when it is logged, which can be a day later.
export function wear(item, date, today = date) {
  // Logging the same day twice counts once, unless the item was washed in between.
  if ((item.lastWorn === date && item.wears > 0) || item.lateFor === date) return item;
  const totalWears = (item.totalWears ?? 0) + 1;
  const lastWorn = item.lastWorn > date ? item.lastWorn : date;
  // Remembered, because a piece that was also worn today does not show it was counted for that day.
  const late = date < today && { lateFor: date };
  // Logged afterwards, and a wash since then already made it clean again.
  if (date < today && item.washedOn >= date) return { ...item, totalWears, lastWorn, ...late };
  return { ...item, wears: (item.wears ?? 0) + 1, totalWears, lastWorn, creased: false, ...late };
}

// Puts back how an item was before it was worn today. What happened since then stays: a wash and the wears after it,
// a wear that was logged for yesterday, and being put in the laundry.
export function unwear(item, { wears, totalWears, lastWorn, washedOn, creased = null }, today) {
  const washedSince = item.washedOn === today && washedOn !== today;
  if (item.lastWorn !== today || !item.wears || washedSince) return item;
  const yesterday = addDays(today, -1);
  const late = Math.max(0, item.totalWears - totalWears - 1);
  return {
    ...item,
    wears: item.wears > wears + 1 + late ? item.wears : Math.max(wears, item.wears - 1),
    totalWears: totalWears + late,
    lastWorn: late && !(lastWorn >= yesterday) ? yesterday : lastWorn,
    creased: late ? false : creased,
  };
}

// Back from the laundry without a wash, good for one more wear.
export const rewear = (item, limits) => (inLaundry(item, limits) ? { ...item, wears: wearLimit(item, limits) - 1 } : item);

// To the laundry before its limit, for example after a spill.
export const soil = (item, limits) => ({ ...item, wears: Math.max(item.wears ?? 0, wearLimit(item, limits) ?? 0) });

// creased: washed and not ironed or worn since.
export const wash = (item, today) => ({ ...item, wears: 0, washedOn: today, creased: true });
export const iron = (item) => ({ ...item, creased: false });
