import { TYPES } from './vocabulary.js';
import { text } from './tags.js';
import { kindOf } from './examples.js';
import { bottoms, completeOutfit, dropClashes, fitsInstead, goTogether, isThin, mainPieces, tops, withoutRejected } from './outfits.js';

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
    // Too thin only counts when there is something warm to wear.
    const thin = outfit && isThin(outfit, weather) && !isThin(listed, weather);
    if (ids && !thin && goTogether(outfit) && !outfits.some((other) => sameItems(other.ids, ids))) {
      // With a piece left out that did not fit, the words can be about something that is not there.
      const said = picks.every((item) => ids.includes(item.id)) ? raw : {};
      outfits.push({ ids, title: text(said.title, 60) || 'Today’s outfit', why: text(said.why, 240), tip: text(said.tip, 200) });
    }
  }
  return outfits;
}

// What makes an outfit another one: its main pieces.
export const lookOf = (outfit) => mainPieces(outfit).map(({ id }) => id).sort().join();

// The first outfit that passes the test: the best one, or else one for each top with each pair of trousers.
function findOutfit(ranked, weather, test) {
  const best = completeOutfit([], ranked, weather);
  if (best && test(best)) return best;
  const lower = bottoms(ranked);
  const pairs = tops(ranked).flatMap((top, i) => lower.map((bottom, j) => ({ pieces: [top, bottom], rank: i + j })));
  for (const { pieces } of pairs.sort((a, b) => a.rank - b.rank)) {
    const outfit = completeOutfit(pieces, ranked, weather);
    if (outfit && test(outfit)) return outfit;
  }
  return null;
}

// The best outfit that was not turned down yet, or null. seen: the looks that were.
export function unseenOutfit(ranked, weather, seen = []) {
  const isNew = (outfit) => goTogether(outfit) && !seen.includes(lookOf(outfit));
  let thin = null;
  // One that is not warm enough only when there is no other.
  return findOutfit(ranked, weather, (outfit) => {
    if (!isNew(outfit)) return false;
    if (!isThin(outfit, weather)) return true;
    thin ??= outfit;
    return false;
  }) ?? thin;
}

// Without an answer, the ranking alone still gives a sensible outfit.
export function plainOutfit(ranked, weather, seen) {
  const outfit = unseenOutfit(ranked, weather, seen) ?? findOutfit(ranked, weather, () => true);
  return outfit && { ids: outfit.map((item) => item.id), title: 'Best match', why: 'Chosen by weather, occasion and what you wore lately.', tip: '', plain: true };
}

// The first option that is still clean, complete and not rejected. fit: the clean clothes that suit the day.
export function currentOption(look, clean, fit = clean, weather = {}) {
  const back = withoutRejected(fit, look.rejected, weather);
  const allowed = clean.filter((item) => !look.rejected.includes(item.id) || back.includes(item));
  return look.options.find(({ ids, own }) => {
    const pieces = allowed.filter((item) => ids.includes(item.id));
    if (pieces.length !== ids.length) return false;
    // Put together by hand, so it does not have to follow the rules. A corrected type can still turn it into two pairs of trousers.
    return own ? bottoms(pieces).length < 2 : completeOutfit(pieces, [], {})?.length === ids.length;
  });
}

// The look without this option, or null when no other outfit is possible.
// First every piece gets a turn, then every combination, and then it starts over.
export function rejectOption(look, option, clean, fit = clean, weather = {}) {
  const outfitOf = ({ ids }) => clean.filter((item) => ids.includes(item.id));
  const fixed = fit.filter((item) => item.fixed).map((item) => item.id);
  const main = mainPieces(outfitOf(option)).map((item) => item.id).filter((id) => !fixed.includes(id));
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
  const changed = { ids: option.ids.map((id) => (id === piece.id ? next.id : id)), ...text, ...(option.own && { own: true }) };
  // Without the count of suitable clothes, new clothes do not replace an outfit put together by hand.
  const { suited, ...kept } = look;
  return {
    ...kept,
    options: [changed, ...look.options.filter((other) => !sameItems(other.ids, option.ids))],
    rejected: look.rejected.filter((id) => !changed.ids.includes(id)),
  };
}

// Outfits around a piece he does not have yet. lists: the numbers of clothes he owns, one list for each outfit.
export function outfitsWith(piece, lists, owned) {
  const outfits = (Array.isArray(lists) ? lists : [])
    .map((numbers) => completeOutfit([].concat(numbers ?? []).map((n) => owned[Number(n) - 1]).filter(Boolean), [{ ...piece, fixed: true }], {}))
    .filter((outfit) => outfit && goTogether(outfit));
  return outfits.filter((outfit, i) => outfits.findIndex((other) => sameItems(other.map(({ id }) => id), outfit.map(({ id }) => id))) === i).slice(0, 3);
}
