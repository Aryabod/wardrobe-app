import { addDays, nextSaturday } from './dates.js';
import { inLaundry } from './laundry.js';

// Everything washed since the previous ironing day. On Saturday itself that is still last week's list.
export function ironingList(items, today, limits) {
  const since = addDays(nextSaturday(today), -7);
  return items.filter((item) => item.needsIroning && item.washedOn >= since && !inLaundry(item, limits));
}
