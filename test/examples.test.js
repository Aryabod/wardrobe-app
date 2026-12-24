import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { EXAMPLES, exampleOf, isCutOut, isSecondColour, readPieces, readVersions, similarItems } from '../app/core/examples.js';
import { readBackup } from '../app/core/backup.js';
import { PATTERNS, TYPES, itemName } from '../app/core/vocabulary.js';
import { suitsDay } from '../app/core/scoring.js';
import { shoppingPrompt } from '../app/prompts.js';
import { item } from './helpers.js';

test('every example belongs to a known type and has a picture', () => {
  for (const [type, names] of Object.entries(EXAMPLES)) {
    assert.ok(Object.hasOwn(TYPES, type), type);
    for (const name of names) if (name) assert.ok(existsSync(new URL(`../app/examples/${name}.webp`, import.meta.url)), name);
  }
});

test('an example shows only while there is no own photo, and follows the type', () => {
  const coat = item('coat', { example: 'puffer', photo: null });
  assert.equal(exampleOf(coat), 'puffer');
  assert.ok(isCutOut(coat));
  assert.equal(exampleOf({ ...coat, type: 'jeans' }), 'jeans');
  assert.equal(exampleOf({ ...coat, photo: 'p1' }), null);
  assert.equal(isCutOut({ ...coat, photo: 'p1' }), false);
  assert.equal(exampleOf(item('accessory')), null);
  assert.equal(exampleOf(item('bag')), null);
  assert.equal(exampleOf({ type: null }), null);
});

test('only the same type and colour counts as similar', () => {
  const jeans = { type: 'jeans', colour: 'navy' };
  const items = [jeans, { type: 'jeans', colour: 'black' }, { type: 'chinos', colour: 'navy' }, { type: 'jeans', colour: null }];
  assert.deepEqual(similarItems({ type: 'jeans', colour: 'navy' }, items), [jeans]);
  assert.deepEqual(similarItems({ type: 'jeans', colour: null }, items), [], 'unknown colour');
});

test('different example pictures are not similar, an unknown one still can be', () => {
  const coat = (example) => ({ type: 'coat', colour: 'black', example });
  assert.equal(similarItems(coat('puffer'), [coat('long-coat')]).length, 0);
  assert.equal(similarItems(coat('puffer'), [coat('puffer'), coat(undefined)]).length, 2);
  assert.equal(similarItems(coat(undefined), [coat('puffer')]).length, 1);
  assert.equal(similarItems(coat('puffer'), [{ ...coat('long-sleeve') }]).length, 1, 'left from another type');
  const trousers = (example) => ({ ...coat(example), type: 'trousers' });
  assert.equal(similarItems(trousers('trousers'), [trousers('dress-trousers')]).length, 1, 'too close to tell apart');
});

test('a described list becomes separate pieces, unclear ones first', () => {
  const answer = {
    items: [
      { text: '2 white t-shirts', type: 't-shirt', colour: 'white', count: 2 },
      { text: 'Black sweater', type: 'sweater', colour: 'black', picture: 'sweater' },
      { text: 'Long coat', type: 'coat', colour: null, picture: 'long-coat', count: 'one' },
      { text: 'Gloves', type: 'accessory', colour: 'black', picture: 'gloves' },
      { text: 'Charger', type: 'cable' },
    ],
    skipped: ['toothbrush', 5],
  };
  const { pieces, skipped } = readPieces(answer, [item('sweater')]);
  assert.deepEqual(pieces.map((piece) => piece.text), ['Long coat', 'Black sweater', '2 white t-shirts', '2 white t-shirts', 'Gloves']);
  assert.deepEqual(pieces.map((piece) => piece.owned), [false, true, false, false, false]);
  assert.equal(pieces.at(-1).example, 'gloves');
  assert.notEqual(pieces[2], pieces[3]);
  assert.deepEqual(skipped, ['toothbrush', 'Charger']);
  const puffer = { items: [{ type: 'coat', colour: 'black', picture: 'puffer' }] };
  assert.equal(readPieces(puffer, [item('coat', { example: 'long-coat' })]).pieces[0].owned, false);
  const hat = readPieces({ items: [{ type: 'hat', colour: 'black', picture: null }] }, [item('hat', { example: 'cap' })]).pieces[0];
  assert.deepEqual([hat.example, exampleOf(hat), hat.owned], [null, 'beanie', true], 'a stand-in picture is not a fact');
  assert.deepEqual(readPieces(null, []), { pieces: [], skipped: [] });
  assert.equal(readPieces({ items: [{ type: 'jeans', count: 1e9 }] }, []).pieces.length, 100);
});

test('the stylist is told which kind of piece it is', () => {
  const line = (type, more) => shoppingPrompt({
    gaps: [], items: [item(type, more)], occasions: {}, styles: [], tier: { max: 1 }, weather: {},
  }).match(/owns:\n.*?, (.*?),/)[1];
  assert.equal(line('coat', { example: 'puffer' }), 'coat (looks like puffer)');
  assert.equal(line('accessory', { example: 'gloves' }), 'accessory (looks like gloves)');
  assert.equal(line('top', { example: 'long-sleeve' }), 'long sleeve');
  assert.equal(line('sweater', { example: 'sweater' }), 'sweater');
  assert.equal(line('coat', { photo: 'p1' }), 'coat', 'never guessed for a photo');
  assert.equal(line('jacket', { example: 'puffer' }), 'jacket', 'left from another type');
});

test('a backup keeps a cut-out that was turned off, and leaves the pictures out', () => {
  const items = [{ id: 'a', type: 'jeans', cut: false }, { id: 'b', type: 'jeans', cut: 'c1' }];
  const { items: read } = readBackup(JSON.stringify({ app: 'wardrobe', version: 1, items }));
  assert.deepEqual(read.map((row) => row.data.cut), [false, undefined]);
});

test('a backup keeps which example an item shows', () => {
  const items = [
    { id: 'a', type: 'coat', colour: 'black', example: 'puffer' },
    { id: 'b', type: 'coat', colour: 'black', example: '../x' },
    { id: 'c', type: 'coat', colour: 'black' },
  ];
  const { items: read } = readBackup(JSON.stringify({ app: 'wardrobe', version: 1, items }));
  assert.deepEqual(read.map((row) => row.data.example), ['puffer', undefined, undefined]);
});

const BARCELONA = { name: 'FC Barcelona home jersey', type: 't-shirt', colour: 'blue', colour2: 'red', pattern: 'stripes', formality: 'very-casual' };

test('a jersey keeps its name, colours and pattern, and is not taken for a plain t-shirt', () => {
  const { pieces: [jersey] } = readPieces({ items: [{ ...BARCELONA, text: 'barca home jersey' }] }, [item('t-shirt', { colour: 'blue', pattern: null })]);
  assert.equal(itemName(jersey), 'FC Barcelona home jersey');
  assert.deepEqual([jersey.colour2, jersey.pattern, jersey.owned], ['red', 'stripes', false]);
  assert.equal(similarItems(jersey, [item('t-shirt', { ...BARCELONA, name: 'fc barcelona Home Jersey' })]).length, 1);
  assert.equal(similarItems(jersey, [item('t-shirt', { ...BARCELONA, name: 'Another club home jersey' })]).length, 0);
  assert.equal(similarItems(jersey, [item('t-shirt', { ...BARCELONA, name: 'FC Barcelona home jersey 2025/26' })]).length, 1, 'the same one with its season');
  assert.equal(similarItems(jersey, [item('t-shirt', { ...BARCELONA, colour2: 'red', pattern: 'hoops' })]).length, 1, 'the name decides, not how a photo was read');
  assert.equal(similarItems({ type: 'jeans', colour: 'blue', name: 'Levi’s 501' }, [item('jeans', { colour: 'blue', name: 'Levis 501' })]).length, 1);
  assert.equal(similarItems({ type: 'shirt', colour: 'blue', pattern: 'stripes', colour2: 'white' }, [item('shirt', { colour: 'blue' })]).length, 1, 'tagged before patterns existed');

  const day = { weather: { minC: 14, maxC: 20, rainChance: 0 }, style: 'casual' };
  const worn = item('t-shirt', { ...jersey, warmth: 'light' });
  assert.deepEqual([['smart-casual', 'formal'], ['casual']].map((allowed) => suitsDay(worn, { ...day, allowed })), [false, true]);
  assert.equal(suitsDay(worn, { ...day, allowed: ['casual'], style: 'minimalist' }), false, 'a pattern is not minimalist');
  assert.match(shoppingPrompt({ gaps: [], items: [worn], occasions: {}, styles: [], tier: { max: 1 }, weather: {} }),
    /"FC Barcelona home jersey", blue with red stripes, t-shirt/);

  const row = { id: 'j', ...BARCELONA, link: 'https://example.com/jersey' };
  const { items: read } = readBackup(JSON.stringify({ app: 'wardrobe', version: 1, items: [row, { ...row, id: 'k', link: 'javascript:alert(1)' }] }));
  assert.deepEqual(['name', 'colour2', 'pattern', 'link'].map((key) => read[0].data[key]), [row.name, 'red', 'stripes', row.link]);
  assert.equal(read[1].data.link, undefined);
});

test('versions from the web have a name, a known colour and a safe link', () => {
  const versions = readVersions({ versions: [
    { ...BARCELONA, url: 'https://example.com/a' }, { ...BARCELONA, url: 'javascript:alert(1)' }, { name: 'No colour' }, { colour: 'red' }, null,
  ] });
  assert.deepEqual(versions.map(({ link }) => link), ['https://example.com/a', null]);
  assert.deepEqual(readVersions(null), []);
});

test('every pattern but a print puts the second colour on a part of the piece', () => {
  const spots = Array.from({ length: 2500 }, (_, i) => [(i % 50) / 50, Math.floor(i / 50) / 50]);
  const share = (pattern) => spots.filter(([x, y]) => isSecondColour(pattern, x, y)).length / spots.length;
  for (const pattern of PATTERNS) if (pattern !== 'print') assert.ok(share(pattern) > 0.3 && share(pattern) < 0.6, `${pattern} ${share(pattern)}`);
  assert.deepEqual([share('print'), share(null)], [0, 0]);
});
