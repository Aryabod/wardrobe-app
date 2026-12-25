import { addDays, daysBetween } from './dates.js';

const AWAY_DAYS = 3;
const COOL = 12;
const WARM = 22;
const MOST = 3;

// The worn outfits of all days, the newest first.
export const entriesOf = (diary) => [...diary].sort((a, b) => b.id.localeCompare(a.id))
  .flatMap(({ id, outfits = {} }) => Object.entries(outfits).map(([key, outfit]) => ({ ...outfit, date: id, key })));

const answers = (diary) => entriesOf(diary).filter(({ felt }) => felt);

// What to ask before today's outfit, or null. last: what was suggested on the last day the app was used.
export function questionFor({ today, last, diary, items }) {
  const yesterday = addDays(today, -1);
  const entries = entriesOf(diary);
  const worn = entries.filter(({ date }) => date === yesterday);
  if (worn.length) {
    const entry = worn.find(({ minC, maxC, felt }) => !felt && ((minC + maxC) / 2 < COOL || (minC + maxC) / 2 > WARM));
    // Three times just right says enough.
    const settled = answers(diary).slice(0, 3).filter(({ felt }) => felt === 'fine').length === 3;
    return entry && !settled ? { kind: 'felt', entry } : null;
  }
  const days = [...items.map(({ lastWorn }) => lastWorn), ...entries.map(({ date }) => date)].filter((date) => date && date < today).sort();
  if (days.at(-1) === yesterday) return null;
  if (last?.date === yesterday) return { kind: 'wore', date: yesterday, ...last };
  if (!days.length) return null;
  return daysBetween(days.at(-1), today) > AWAY_DAYS ? { kind: 'laundry' } : { kind: 'wore', date: yesterday, ids: null };
}

// One odd day says little, so only the same answer twice in a row counts.
export function nextFeeling(feelsCold, felt, diary) {
  if (felt === 'fine' || answers(diary)[0]?.felt !== felt) return feelsCold;
  return Math.max(-MOST, Math.min(MOST, feelsCold + (felt === 'cold' ? 1 : -1)));
}
