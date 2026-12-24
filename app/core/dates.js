// Dates are local "YYYY-MM-DD" strings, so they compare and sort as text.

const DAY = 86400000;
const toUtc = (date) => new Date(`${date}T00:00:00Z`);

export const localDate = (now = new Date()) => [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, '0'),
  String(now.getDate()).padStart(2, '0'),
].join('-');

export const addDays = (date, days) => new Date(toUtc(date).getTime() + days * DAY).toISOString().slice(0, 10);

export const daysBetween = (from, to) => (toUtc(to) - toUtc(from)) / DAY;

// Today, if today is Saturday.
export const nextSaturday = (today) => addDays(today, 6 - toUtc(today).getUTCDay());

// shortcut: northern hemisphere only, change if the city is ever south of the equator.
export function season(date) {
  return ['winter', 'spring', 'summer', 'autumn'][Math.floor((Number(date.slice(5, 7)) % 12) / 3)];
}
