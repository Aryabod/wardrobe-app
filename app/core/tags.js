import { TYPES, WARMTH, FORMALITY, SEASONS, COLOURS, COLOUR_ALIASES } from './vocabulary.js';

// Text from outside the app, shortened. Anything else becomes empty.
export const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const slug = (value) => String(value ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');

function cleanColour(value) {
  for (const part of String(value ?? '').split(/[/,&]| and /i)) {
    const name = slug(part);
    // "dark-green" and "light-grey" fall back to the plain colour.
    for (const candidate of [name, name.replace(/^(dark|light|pale|bright)-/, '')]) {
      const colour = Object.hasOwn(COLOUR_ALIASES, candidate) ? COLOUR_ALIASES[candidate] : candidate;
      if (Object.hasOwn(COLOURS, colour)) return colour;
    }
  }
  return null;
}

const pick = (value, allowed, fallback) => (allowed.includes(slug(value)) ? slug(value) : fallback);

// Turns a tagging answer into values the app knows. type and colour are null when not recognised.
export function cleanTags(raw) {
  return {
    type: pick(raw?.type, Object.keys(TYPES), null),
    colour: cleanColour(raw?.colour),
    warmth: pick(raw?.warmth, WARMTH, 'medium'),
    formality: pick(raw?.formality, FORMALITY, 'casual'),
    // No seasons means all year.
    seasons: SEASONS.filter((s) => [].concat(raw?.seasons ?? []).map(slug).includes(s)),
    needsIroning: raw?.needsIroning === true,
  };
}
