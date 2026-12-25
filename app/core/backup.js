import { TYPES, FORMALITY } from './vocabulary.js';
import { cleanTags, text } from './tags.js';
import { pickedExample, webLink } from './examples.js';

export const BACKUP_VERSION = 1;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[\w-]{1,100}$/;
const isId = (value) => typeof value === 'string' && ID.test(value);
const count = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
const isLimit = (value) => value === null || count(value) > 0;
const list = (value) => (Array.isArray(value) ? value : []);

// Cut-outs are left out: the app makes them again from the photos, except where they were turned off.
function cleanItem(raw) {
  const item = {
    ...cleanTags(raw),
    photo: text(raw.photo, 100) || null,
    addedAt: text(raw.addedAt, 40),
    wears: count(raw.wears),
    totalWears: count(raw.totalWears),
  };
  for (const key of ['lastWorn', 'washedOn']) if (typeof raw[key] === 'string' && DATE.test(raw[key])) item[key] = raw[key];
  // Not known is something else than plain.
  if (raw.pattern === undefined) delete item.pattern;
  if (isLimit(raw.wearLimit)) item.wearLimit = raw.wearLimit;
  if (raw.cut === false) item.cut = false;
  if (typeof raw.creased === 'boolean') item.creased = raw.creased;
  if (raw.away === true) item.away = true;
  const never = list(raw.never).filter(isId);
  if (never.length) item.never = never;
  if (webLink(raw.link)) item.link = raw.link;
  const example = pickedExample({ type: item.type, example: raw.example });
  if (example) item.example = example;
  return item;
}

function cleanSettings(raw) {
  const settings = { city: text(raw?.city, 80), styleNotes: text(raw?.styleNotes, 2000) };
  const occasions = Object.entries(raw?.occasions ?? {})
    .map(([name, levels]) => [text(name, 40), FORMALITY.filter((level) => list(levels).includes(level))])
    .filter(([name, levels]) => name && levels.length);
  const styles = list(raw?.styles).map((style) => text(style, 40)).filter(Boolean);
  const budgets = list(raw?.budgets)
    .map((tier) => ({ name: text(tier?.name, 40), max: Number(tier?.max) }))
    .filter((tier) => tier.name && tier.max > 0);
  if ([-3, -2, -1, 1, 2, 3].includes(raw?.feelsCold)) settings.feelsCold = raw.feelsCold;
  // Left out when empty, so the defaults apply.
  if (occasions.length) settings.occasions = Object.fromEntries(occasions);
  if (styles.length) settings.styles = styles;
  if (budgets.length) settings.budgets = budgets;
  settings.limits = Object.fromEntries(
    Object.entries(raw?.limits ?? {}).filter(([type, limit]) => Object.hasOwn(TYPES, type) && isLimit(limit)),
  );
  return settings;
}

const FELT = ['cold', 'fine', 'warm'];
function cleanDay(raw) {
  const outfits = Object.entries(raw.outfits ?? {}).map(([key, outfit]) => {
    const clean = { ids: list(outfit?.ids).filter(isId) };
    for (const part of ['occasion', 'style', 'title']) clean[part] = text(outfit?.[part], 60);
    if (Number.isFinite(outfit?.minC) && Number.isFinite(outfit?.maxC)) Object.assign(clean, { minC: outfit.minC, maxC: outfit.maxC });
    if (FELT.includes(outfit?.felt)) clean.felt = outfit.felt;
    return [text(key, 100), clean];
  });
  return { outfits: Object.fromEntries(outfits.filter(([key, { ids }]) => key && ids.length)) };
}

// Reads a backup file and keeps only what the app knows.
export function readBackup(json) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('This file is damaged or not a backup.');
  }
  if (raw?.app !== 'wardrobe') throw new Error('This is not a wardrobe backup.');
  if (raw.version !== BACKUP_VERSION) throw new Error('This backup was made by a different version of the app.');
  const entries = (value) => list(value).filter((entry) => ID.test(text(entry?.id, 101)));
  return {
    settings: cleanSettings(raw.settings),
    items: entries(raw.items).map((entry) => ({ id: entry.id, data: cleanItem(entry) })),
    lookbook: entries(raw.lookbook).map((entry) => ({
      id: entry.id, data: { photo: text(entry.photo, 100) || null, addedAt: text(entry.addedAt, 40) },
    })),
    diary: entries(raw.diary).filter(({ id }) => DATE.test(id)).map((entry) => ({ id: entry.id, data: cleanDay(entry) })),
    photos: raw.photos ?? {},
  };
}
