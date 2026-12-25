// Adapted from Wardrowbe's garment vocabulary (MIT, see NOTICE).

// Menswear only.
// slot: where the piece sits on the body.
// limit: wears before washing, null = never washed.
export const TYPES = {
  't-shirt': { slot: 'base', limit: 1 },
  shirt: { slot: 'base', limit: 1 },
  polo: { slot: 'base', limit: 1 },
  top: { slot: 'base', limit: 1 },
  'tank-top': { slot: 'base', limit: 1 },
  sweater: { slot: 'layered', limit: 3 },
  sweatshirt: { slot: 'layered', limit: 4 },
  hoodie: { slot: 'hoodie', limit: 4 },
  cardigan: { slot: 'mid', limit: 5 },
  vest: { slot: 'mid', limit: 5 },
  // Mid rather than outer, so a coat can go over it.
  blazer: { slot: 'mid', limit: 5 },
  jacket: { slot: 'outer', limit: 10 },
  // Includes parkas and puffers.
  coat: { slot: 'outer', limit: null },
  poncho: { slot: 'outer', limit: 8 },
  jeans: { slot: 'bottom', limit: 4 },
  trousers: { slot: 'bottom', limit: 4 },
  joggers: { slot: 'bottom', limit: 4 },
  shorts: { slot: 'bottom', limit: 3 },
  overalls: { slot: 'bottom', limit: 5 },
  suit: { slot: 'suit', limit: 5 },
  socks: { slot: 'socks', limit: 1 },
  shoes: { slot: 'footwear', limit: null },
  sneakers: { slot: 'footwear', limit: null },
  boots: { slot: 'footwear', limit: null },
  sandals: { slot: 'footwear', limit: null },
  tie: { slot: 'accessory', limit: null },
  hat: { slot: 'accessory', limit: null },
  scarf: { slot: 'accessory', limit: null },
  belt: { slot: 'accessory', limit: null },
  bag: { slot: 'accessory', limit: null },
  watch: { slot: 'accessory', limit: null },
  accessory: { slot: 'accessory', limit: null },
};

export const WARMTH = ['light', 'medium', 'warm'];

// Shown instead of the type where that alone is not clear.
const TYPE_NAMES = { shirt: 'button-up', top: 'long sleeve' };
export const typeName = (type) => TYPE_NAMES[type] ?? type;
// A name of its own comes first, such as "FC Barcelona home jersey".
export const itemName = (item) => item.name || [item.colour, item.type ? typeName(item.type) : 'item'].filter(Boolean).join(' ');

// Ordered, so the distance between two entries is meaningful.
export const FORMALITY = ['very-casual', 'casual', 'smart-casual', 'business-casual', 'formal', 'very-formal'];

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

export const OCCASIONS = {
  office: ['smart-casual', 'business-casual', 'formal'],
  daily: ['very-casual', 'casual', 'smart-casual'],
  'going out': ['smart-casual', 'business-casual', 'formal'],
};

// What each style means and which clothes belong to it, by picture where a type has more than one, else by type.
// wears: what makes the style. fine: only when nothing better is clean. Anything that is in neither looks wrong.
// least: how smart a piece has to be. plain: without patterns. loud: colours that do not suit it. neat: only plain sneakers in a quiet colour.
// needs: at least one of these, or a jersey.
const SMALL = ['socks', 'watch', 'gloves', 'bag', 'accessory'];
const DRESSED = [...SMALL, 'belt', 'scarf'];
const LOUD = ['yellow', 'orange', 'purple', 'gold'];
export const QUIET = ['white', 'cream', 'grey', 'black', 'navy'];
export const STYLES = {
  casual: {
    means: 'relaxed and simple, nothing dressy',
    wears: [...DRESSED, 't-shirt', 'top', 'shirt', 'short-sleeve-shirt', 'polo', 'tank-top', 'sweater', 'quarter-zip', 'sweatshirt', 'hoodie', 'cardigan', 'vest',
      'jacket', 'bomber', 'leather-jacket', 'denim-jacket', 'coat', 'long-coat', 'puffer', 'jeans', 'trousers', 'dress-trousers', 'joggers', 'shorts', 'overalls',
      'sneakers', 'boots', 'loafers', 'sandals', 'hat', 'beanie', 'cap'],
    fine: ['shoes'],
  },
  classic: {
    means: 'timeless and neat: a button-up, polo or plain knit with trousers or clean jeans',
    least: 'casual',
    loud: LOUD,
    neat: true,
    wears: [...DRESSED, 'tie', 'shirt', 'polo', 'sweater', 'quarter-zip', 'cardigan', 'vest', 'blazer', 'suit', 'long-coat', 'jeans', 'trousers', 'dress-trousers',
      'shoes', 'dress-shoes', 'loafers', 'boots', 'sneakers'],
    fine: ['t-shirt', 'top', 'short-sleeve-shirt', 'jacket', 'bomber', 'leather-jacket', 'coat', 'shorts', 'hat', 'beanie'],
  },
  minimalist: {
    means: 'few plain pieces in neutral colours, clean lines, no patterns, no bright colours',
    least: 'casual',
    plain: true,
    loud: [...LOUD, 'red', 'pink', 'burgundy'],
    neat: true,
    wears: [...DRESSED, 't-shirt', 'top', 'shirt', 'polo', 'sweater', 'quarter-zip', 'sweatshirt', 'blazer', 'long-coat', 'bomber', 'jeans', 'trousers', 'dress-trousers', 'shorts',
      'sneakers', 'loafers', 'boots', 'beanie'],
    fine: ['short-sleeve-shirt', 'hoodie', 'cardigan', 'vest', 'suit', 'jacket', 'leather-jacket', 'denim-jacket', 'coat', 'puffer', 'shoes', 'dress-shoes', 'hat', 'cap'],
  },
  sporty: {
    means: 'athletic: joggers, hoodies, sweatshirts, t-shirts and sneakers. Never knitwear, a collar or anything dressy. Jeans only when there are no joggers in the list, and then with a hoodie, sweatshirt or jersey',
    needs: ['joggers', 'shorts', 'hoodie', 'sweatshirt'],
    wears: [...SMALL, 't-shirt', 'top', 'tank-top', 'sweatshirt', 'hoodie', 'jacket', 'puffer', 'joggers', 'shorts', 'sneakers', 'hat', 'beanie', 'cap'],
    // Joggers do not suit every occasion.
    fine: ['polo', 'bomber', 'coat', 'jeans'],
  },
  streetwear: {
    means: 'loose and layered: hoodies, sweatshirts, t-shirts, jeans or joggers, a puffer or short jacket, and sneakers. Nothing dressy, no fine knits',
    wears: [...DRESSED, 't-shirt', 'top', 'short-sleeve-shirt', 'sweatshirt', 'hoodie', 'jacket', 'bomber', 'leather-jacket', 'denim-jacket', 'puffer',
      'jeans', 'joggers', 'shorts', 'overalls', 'sneakers', 'boots', 'hat', 'beanie', 'cap'],
    fine: ['tank-top', 'shirt', 'polo', 'sweater', 'cardigan', 'coat', 'long-coat', 'trousers', 'dress-trousers', 'loafers', 'sandals'],
  },
  elegant: {
    means: 'refined and polished: dress trousers, a button-up, polo or fine knit, leather shoes and a long coat. Few colours, no sporty pieces',
    least: 'smart-casual',
    loud: [...LOUD, 'red'],
    wears: [...DRESSED, 'tie', 'shirt', 'polo', 'sweater', 'quarter-zip', 'cardigan', 'vest', 'blazer', 'suit', 'long-coat', 'trousers', 'dress-trousers',
      'shoes', 'dress-shoes', 'loafers', 'boots'],
    fine: ['t-shirt', 'top', 'short-sleeve-shirt', 'coat', 'sneakers'],
  },
};

export const DEFAULT_SETTINGS = {
  city: '',
  occasions: OCCASIONS,
  styles: Object.keys(STYLES),
  // Highest price per item, in euros.
  budgets: [{ name: 'low', max: 30 }, { name: 'medium', max: 80 }, { name: 'high', max: 200 }],
  // Wear limits that differ from TYPES, by type.
  limits: {},
  // How many degrees colder a day feels to him than to most.
  feelsCold: 0,
  // Written from the lookbook photos.
  styleNotes: '',
};

export const COLOURS = {
  black: '#1a1a1a',
  white: '#fafafa',
  grey: '#808080',
  navy: '#1b2a4a',
  blue: '#4a7db8',
  'light-blue': '#9cbfe0',
  red: '#c44536',
  burgundy: '#722f37',
  pink: '#e8a0b0',
  green: '#4a7c59',
  olive: '#707b52',
  yellow: '#d4a84b',
  orange: '#d2691e',
  purple: '#6b5b7a',
  brown: '#8b5a3c',
  tan: '#c9b896',
  beige: '#d4c4a8',
  cream: '#f5f5dc',
  gold: '#b08d3c',
  'light-gold': '#e0b97d',
  silver: '#bfc1c2',
};

// How the second colour is used. Stripes go up and down, hoops go around.
export const PATTERNS = ['stripes', 'hoops', 'halves', 'sleeves', 'checks', 'print'];

export const COLOUR_ALIASES = {
  gray: 'grey',
  charcoal: 'grey',
  'off-white': 'cream',
  ivory: 'cream',
  wine: 'burgundy',
  maroon: 'burgundy',
  'army-green': 'olive',
  'dark-blue': 'navy',
  'navy-blue': 'navy',
  'royal-blue': 'blue',
  teal: 'blue',
  'sky-blue': 'light-blue',
  'baby-blue': 'light-blue',
  camel: 'tan',
  khaki: 'tan',
  rust: 'orange',
  coral: 'pink',
  rose: 'pink',
  mauve: 'purple',
  lavender: 'purple',
  mustard: 'yellow',
};
