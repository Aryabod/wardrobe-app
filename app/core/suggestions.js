import { TYPES } from './vocabulary.js';
import { text } from './tags.js';
import { kindOf } from './examples.js';
import { bottoms, completeOutfit, dropClashes, fitsInstead, goTogether, mainPieces, tops, withoutRejected } from './outfits.js';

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

const sameItems = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

// Turns an answer with 1-based item numbers into wearable outfits.
export function readOutfits(answer, listed, weather) {
  const outfits = [];
  for (const raw of Array.isArray(answer?.outfits) ? answer.outfits : []) {
    const picks = [...new Set([].concat(raw?.items ?? []))].map((n) => listed[Number(n) - 1]).filter(Boolean);
    const buttonUp = dropClashes(picks).some((item) => kindOf(item) === 'shirt');
    const outfit = picks.length ? completeOutfit(picks.filter(({ type }) => type !== 'tie' || buttonUp), listed, weather) : null;
    const ids = outfit?.map((item) => item.id);
    if (ids && goTogether(outfit) && !outfits.some((other) => sameItems(other.ids, ids))) {
      // With a piece left out that did not fit, the words can be about something that is not there.
      const said = picks.every((item) => ids.includes(item.id)) ? raw : {};
      outfits.push({ ids, title: text(said.title, 60) || 'Today’s outfit', why: text(said.why, 240), tip: text(said.tip, 200) });
    }
  }
  return outfits;
}

// What makes an outfit another one: its main pieces.
export const lookOf = (outfit) => mainPieces(outfit).map(({ id }) => id).sort().join();

// The best outfit that was not turned down yet, or null. seen: the looks that were.
export function unseenOutfit(ranked, weather, seen = []) {
  const best = completeOutfit([], ranked, weather);
  const isNew = (outfit) => outfit && goTogether(outfit) && !seen.includes(lookOf(outfit));
  if (isNew(best)) return best;
  const lower = bottoms(ranked);
  const pairs = tops(ranked).flatMap((top, i) => lower.map((bottom, j) => ({ pieces: [top, bottom], rank: i + j })));
  for (const { pieces } of pairs.sort((a, b) => a.rank - b.rank)) {
    const outfit = completeOutfit(pieces, ranked, weather);
    if (isNew(outfit)) return outfit;
  }
  return null;
}

// Without an answer, the ranking alone still gives a sensible outfit.
export function plainOutfit(ranked, weather, seen) {
  const outfit = unseenOutfit(ranked, weather, seen) ?? completeOutfit([], ranked, weather);
  return outfit && { ids: outfit.map((item) => item.id), title: 'Best match', why: 'Chosen by weather, occasion and what you wore lately.', tip: '', plain: true };
}

// The first option that is still clean, complete and not rejected. fit: the clean clothes that suit the day.
export function currentOption(look, clean, fit = clean, weather = {}) {
  const back = withoutRejected(fit, look.rejected, weather);
  const allowed = clean.filter((item) => !look.rejected.includes(item.id) || back.includes(item));
  return look.options.find(({ ids }) => {
    const pieces = allowed.filter((item) => ids.includes(item.id));
    // A corrected type can turn an outfit into two pairs of trousers.
    return pieces.length === ids.length && completeOutfit(pieces, [], {})?.length === ids.length;
  });
}

// The look without this option, or null when no other outfit is possible.
// First every piece gets a turn, then every combination, and then it starts over.
export function rejectOption(look, option, clean, fit = clean, weather = {}) {
  const outfitOf = ({ ids }) => clean.filter((item) => ids.includes(item.id));
  const main = mainPieces(outfitOf(option)).map((item) => item.id);
  const now = lookOf(outfitOf(option));
  const all = [...(look.seen ?? []), now];
  const tries = [all, [now]].flatMap((seen) => [[...new Set([...look.rejected, ...main])], main, []].map((rejected) => ({ rejected, seen })));
  const next = tries.find(({ rejected, seen }) => unseenOutfit(shortlist(withoutRejected(fit, rejected, weather)), weather, seen));
  return next ? { ...look, ...next, options: look.options.filter((other) => !next.seen.includes(lookOf(outfitOf(other)))) } : null;
}

// What could be worn instead of one piece of an outfit, in the order given.
export const swapChoices = (outfit, piece, ranked) => ranked
  .filter((item) => !outfit.some(({ id }) => id === item.id) && fitsInstead(item, piece, outfit))
  .slice(0, PER_SLOT);

// Puts the changed outfit first, so it is the one shown.
export function swapPiece(look, option, piece, next, text) {
  const changed = { ids: option.ids.map((id) => (id === piece.id ? next.id : id)), ...text };
  // Without the count of suitable clothes, new clothes do not replace an outfit put together by hand.
  const { suited, ...kept } = look;
  return {
    ...kept,
    options: [changed, ...look.options.filter((other) => !sameItems(other.ids, option.ids))],
    rejected: look.rejected.filter((id) => !changed.ids.includes(id)),
  };
}
