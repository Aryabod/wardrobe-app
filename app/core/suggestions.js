import { TYPES } from './vocabulary.js';
import { completeOutfit, fitsInstead, mainPieces, withoutRejected } from './outfits.js';

const PER_SLOT = 12;

// The best few of each kind, so a big wardrobe keeps shoes and trousers in the running.
export function shortlist(ranked) {
  const counts = {};
  return ranked.filter(({ type }) => {
    const { slot } = TYPES[type];
    counts[slot] = (counts[slot] ?? 0) + 1;
    return counts[slot] <= PER_SLOT;
  });
}

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const sameItems = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

// Turns an answer with 1-based item numbers into wearable outfits.
export function readOutfits(answer, listed, weather) {
  const outfits = [];
  for (const raw of Array.isArray(answer?.outfits) ? answer.outfits : []) {
    const picks = [...new Set([].concat(raw?.items ?? []))].map((n) => listed[Number(n) - 1]).filter(Boolean);
    const outfit = picks.length ? completeOutfit(picks, listed, weather) : null;
    const ids = outfit?.map((item) => item.id);
    if (ids && !outfits.some((other) => sameItems(other.ids, ids))) {
      outfits.push({ ids, title: text(raw.title, 60) || 'Today’s outfit', why: text(raw.why, 240), tip: text(raw.tip, 200) });
    }
  }
  return outfits;
}

// Without an answer, the ranking alone still gives a sensible outfit.
export function plainOutfit(ranked, weather) {
  const outfit = completeOutfit([], ranked, weather);
  return outfit && { ids: outfit.map((item) => item.id), title: 'Best match', why: 'Chosen by weather, occasion and what you wore lately.', tip: '' };
}

// The first option that is still clean and not rejected.
export function currentOption(look, clean) {
  const allowed = withoutRejected(clean, look.rejected).map((item) => item.id);
  return look.options.find((option) => option.ids.every((id) => allowed.includes(id)));
}

// The new list of rejected ids, or null when no other outfit is possible.
export function rejectOption(look, option, clean) {
  const main = mainPieces(clean.filter((item) => option.ids.includes(item.id))).map((item) => item.id);
  const comesBack = (rejected) => {
    const allowed = withoutRejected(clean, rejected).map((item) => item.id);
    return main.every((id) => allowed.includes(id));
  };
  const all = [...new Set([...look.rejected, ...main])];
  if (!comesBack(all)) return all;
  // Everything has been rejected once, so start over with only this outfit left out.
  return comesBack(main) ? null : main;
}

// What could be worn instead of one piece of an outfit, in the order given.
export const swapChoices = (outfit, piece, ranked) => ranked
  .filter((item) => !outfit.some(({ id }) => id === item.id) && fitsInstead(item, piece, outfit))
  .slice(0, PER_SLOT);

// Puts the changed outfit first, so it is the one shown.
export function swapPiece(look, option, piece, next, text) {
  const changed = { ids: option.ids.map((id) => (id === piece.id ? next.id : id)), ...text };
  return {
    options: [changed, ...look.options.filter((other) => !sameItems(other.ids, option.ids))],
    rejected: look.rejected.filter((id) => !changed.ids.includes(id)),
  };
}
