import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { EXAMPLES, exampleOf, isCutOut, readPieces, similarItems } from '../app/core/examples.js';
import { readBackup } from '../app/core/backup.js';
import { TYPES } from '../app/core/vocabulary.js';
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
