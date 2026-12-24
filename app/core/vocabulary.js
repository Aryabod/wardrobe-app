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

// What each style means. Clothes to avoid, by type or by picture, are only used when nothing better is clean.
// least: how smart a piece has to be. plain: without patterns.
const DRESSY = ['suit', 'blazer', 'tie', 'shoes', 'dress-trousers'];
export const STYLES = {
  casual: { means: 'relaxed and simple, nothing dressy', avoid: ['suit', 'tie'] },
  classic: { means: 'timeless and neat: a button-up, polo or plain knit with trousers or clean jeans', least: 'casual', avoid: ['hoodie', 'joggers', 'tank-top'] },
  minimalist: { means: 'few plain pieces in neutral colours, no patterns, no bright colours', avoid: ['tie'], plain: true },
  sporty: { means: 'athletic and comfortable: sneakers, sweatshirts, hoodies, zips and joggers where the occasion allows them', avoid: [...DRESSY, 'shirt', 'long-coat', 'belt'] },
  streetwear: { means: 'loose and layered: hoodies, t-shirts, jeans, puffers and sneakers', avoid: DRESSY },
  elegant: {
    means: 'refined and polished: dress trousers, a button-up or fine knit, leather shoes and a long coat. Few colours, no sporty pieces',
    least: 'smart-casual',
    avoid: ['jeans', 'joggers', 'shorts', 'hoodie', 'sweatshirt', 't-shirt', 'tank-top', 'sneakers', 'sandals', 'puffer', 'cap'],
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
