import { similarItems } from './buying.js';
import { cleanTags } from './tags.js';

// The pictures in examples/, by type. The first one is used when none was picked.
// Types that are not here have no picture.
export const EXAMPLES = {
  't-shirt': ['t-shirt'],
  shirt: ['shirt', 'short-sleeve-shirt'],
  polo: ['polo'],
  top: ['long-sleeve'],
  'tank-top': ['tank-top'],
  sweater: ['sweater', 'quarter-zip'],
  sweatshirt: ['sweatshirt', 'quarter-zip'],
  hoodie: ['hoodie'],
  cardigan: ['cardigan'],
  vest: ['vest'],
  blazer: ['blazer'],
  jacket: ['bomber', 'leather-jacket', 'denim-jacket'],
  coat: ['long-coat', 'puffer'],
  jeans: ['jeans'],
  trousers: ['trousers', 'dress-trousers'],
  joggers: ['joggers'],
  shorts: ['shorts'],
  suit: ['blazer'],
  shoes: ['dress-shoes', 'loafers'],
  sneakers: ['sneakers'],
  boots: ['boots'],
  sandals: ['sandals'],
  tie: ['tie'],
  hat: ['beanie', 'cap'],
  scarf: ['scarf'],
  belt: ['belt'],
  watch: ['watch'],
  // Can be anything, so there is no picture unless it is gloves.
  accessory: [null, 'gloves'],
};

// The example picture that stands in for an item's own photo, or null.
export function exampleOf({ type, photo, example }) {
  const names = EXAMPLES[type];
  if (photo || !names) return null;
  return names.includes(example) ? example : names[0];
}

export const isCutOut = (item) => Boolean(item.cut || exampleOf(item));

const MOST = 100;
const words = (value) => (typeof value === 'string' ? value.trim().slice(0, 60) : '');

// Turns the answer about a described list into pieces to check, those that need a look first.
export function readPieces(answer, items) {
  const pieces = [];
  const skipped = [].concat(answer?.skipped ?? []).map(words).filter(Boolean);
  for (const raw of [].concat(answer?.items ?? [])) {
    const tags = cleanTags(raw);
    if (!tags.type) {
      if (words(raw?.text)) skipped.push(words(raw.text));
      continue;
    }
    const piece = { ...tags, example: exampleOf({ type: tags.type, example: raw.picture }), text: words(raw.text) };
    const count = Math.min(Math.max(1, Math.floor(Number(raw.count)) || 1), MOST - pieces.length);
    for (let n = 0; n < count; n += 1) pieces.push({ ...piece, owned: similarItems(tags, items).length > 0 });
  }
  const look = (piece) => (piece.colour ? (piece.owned ? 1 : 2) : 0);
  return { pieces: pieces.sort((a, b) => look(a) - look(b)), skipped };
}
