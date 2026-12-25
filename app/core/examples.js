import { cleanTags, text } from './tags.js';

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

// The picture that was picked for this type, or null.
export const pickedExample = ({ type, example }) => (example && EXAMPLES[type]?.includes(example) ? example : null);

// What kind of piece it is: a puffer rather than a coat. Just the type when that says enough, or when nothing more is known.
export const kindOf = (item) => (EXAMPLES[item.type]?.length > 1 && pickedExample(item)) || item.type;

// The example picture that stands in for an item's own photo, or null.
export function exampleOf(item) {
  const names = EXAMPLES[item.type];
  if (item.photo || !names) return null;
  return pickedExample(item) ?? names[0];
}

export const isCutOut = (item) => Boolean(item.cut || exampleOf(item));

// Whether this place on a drawn piece has the second colour. x and y go from 0 to 1.
export function isSecondColour(pattern, x, y) {
  const odd = (value, count) => Math.floor(value * count) % 2 === 1;
  if (pattern === 'stripes') return odd(x, 11);
  if (pattern === 'hoops') return odd(y, 9);
  if (pattern === 'checks') return odd(x, 12) !== odd(y, 10);
  if (pattern === 'halves') return x > 0.5;
  // Where the sleeves are on the pictures of tops.
  if (pattern === 'sleeves') return x < 0.2 || x > 0.8;
  return false;
}

// The two pictures of trousers are too close to tell pairs apart.
const lookOf = (item) => (item.type === 'trousers' ? null : pickedExample(item));

const patternOf = (item) => (item.pattern ? `${item.pattern} ${item.colour2 ?? ''}` : '');
// With two names, those decide: one photo gives stripes of red, another of burgundy.
// Clothes tagged before patterns existed have none, which says nothing about them.
const samePattern = (a, b) => (a.name && b.name) || a.pattern === undefined || b.pattern === undefined || patternOf(a) === patternOf(b);

// "Atlético" and "Atletico" are one word, like "Levi's" and "Levis".
const wordsOf = (name) => name.normalize('NFD').replace(/[\p{M}'’]/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// "FC Barcelona home jersey" can be the one of 2025/26. Without a name, nothing is known.
function sameName(a, b) {
  if (!a || !b) return true;
  const [short, long] = [wordsOf(a), wordsOf(b)].sort((one, other) => one.length - other.length);
  return short.every((word) => long.includes(word));
}

// Pieces that are nearly the same as this one. Different picked pictures, patterns or names mean different pieces.
export const similarItems = (piece, items) => items.filter((item) => piece.colour
  && item.type === piece.type && item.colour === piece.colour
  && samePattern(item, piece) && sameName(item.name, piece.name)
  && (!lookOf(piece) || !lookOf(item) || lookOf(item) === lookOf(piece)));

const MOST = 100;
const words = (value) => text(value, 60);

export const webLink = (value) => (/^https:\/\/\S{1,500}$/.test(value) ? value : null);

// The versions of a named piece that were found on the web, without those of which the colour is unknown.
export const readVersions = (answer) => [].concat(answer?.versions ?? []).map((raw) => {
  const { name, colour, colour2, pattern } = cleanTags(raw);
  return { name, colour, colour2, pattern, link: webLink(raw?.url) };
}).filter(({ name, colour }) => name && colour).slice(0, 4);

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
    const piece = { ...tags, example: pickedExample({ type: tags.type, example: raw.picture }), text: words(raw.text) };
    const wanted = Math.max(1, Math.floor(Number(raw.count)) || 1);
    const count = Math.min(wanted, MOST - pieces.length);
    if (count < wanted) skipped.push(`${wanted - count} × ${piece.text || tags.type}`);
    for (let n = 0; n < count; n += 1) pieces.push({ ...piece, owned: similarItems(piece, items).length > 0 });
  }
  const look = (piece) => (piece.colour ? (piece.owned ? 1 : 2) : 0);
  return { pieces: pieces.sort((a, b) => look(a) - look(b)), skipped };
}
