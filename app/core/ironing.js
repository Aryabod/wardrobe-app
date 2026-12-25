import { addDays, nextSaturday } from './dates.js';
import { inLaundry } from './laundry.js';

// Clothes washed before this was kept track of are on the list until the next ironing day.
export const isCreased = (item, today) => item.needsIroning === true && (item.creased ?? item.washedOn >= addDays(nextSaturday(today), -7));

// Everything that was washed and still has to be ironed.
export const ironingList = (items, today, limits) => items.filter((item) => isCreased(item, today) && !inLaundry(item, limits));
