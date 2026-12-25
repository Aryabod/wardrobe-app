// One small test for each rule that could be broken without any other test noticing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { item } from './helpers.js';
import { completeOutfit, suitable } from '../app/core/outfits.js';
import { recencyScore, suitsDay, weatherScore } from '../app/core/scoring.js';
import { currentOption, plainOutfit, readOutfits, rejectOption } from '../app/core/suggestions.js';
import { cleanTags } from '../app/core/tags.js';
import { cleanWeather } from '../app/core/weather.js';
import { readPieces, similarItems } from '../app/core/examples.js';
import { readBackup } from '../app/core/backup.js';
import { verdict } from '../app/core/buying.js';
import { OCCASIONS } from '../app/core/vocabulary.js';

const docs = {};
const events = [];
let answer;
let asked;
let createFails = false;
const ref = (path) => ({
  id: path.split('/')[1],
  get: async () => ({ exists: path in docs, data: () => docs[path], metadata: { fromCache: false } }),
  set: async (data) => { docs[path] = structuredClone(data); },
});
const deleted = [];
const apis = {
  db: { doc: ref, collection: (name) => ({ doc: (id = 'new') => ref(`${name}/${id}`) }) },
  assets: { upload: async () => ({ id: 'fresh' }), delete: async (id) => { deleted.push(id); } },
  sample: { limits: async () => ({}), json: async (prompt) => { asked = prompt; if (answer instanceof Error) throw answer; return answer; } },
  mcp: { callTool: async (s, tool, input) => { if (tool === 'create_event' && createFails) throw new Error('offline'); return { payload: { events } }; } },
};
globalThis.claude = { use: async (name) => apis[name] ?? null };
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (done) => done(new Blob(['x'])) }) };
const { state } = await import('../app/store.js');
const stylist = await import('../app/stylist.js');
const reminder = await import('../app/reminder.js');
const { loadBackup } = await import('../app/backup.js');
const { localDate } = await import('../app/core/dates.js');
const cold = { minC: 2, maxC: 8, rainChance: 0 };

test('loading a backup keeps a photo that is here, and restores a lookbook photo', async () => {
  Object.assign(docs, { 'items/h': { type: 'hat', photo: 'mine' }, 'lookbook/l': { photo: null } });
  Object.assign(state, { ready: true, items: [{ id: 'h', type: 'hat', photo: 'mine' }], lookbook: [{ id: 'l', photo: null }] });
  const file = { app: 'wardrobe', version: 1, items: [{ id: 'h', type: 'hat', photo: 'p' }], lookbook: [{ id: 'l', photo: 'p' }], photos: { p: 'data:image/jpeg;base64,AA==' } };
  await loadBackup(new Blob([JSON.stringify(file)]), () => {});
  assert.deepEqual([docs['items/h'].photo, docs['lookbook/l'].photo], ['mine', 'fresh']);
});

test('a date with a time is not a date', () => {
  const { items: [{ data }] } = readBackup(JSON.stringify({ app: 'wardrobe', version: 1, items: [{ id: 'a', type: 'hat', lastWorn: '2026-12-01T10:00:00Z', washedOn: ['2026-12-01'] }] }));
  assert.deepEqual([data.lastWorn, data.washedOn], [undefined, undefined]);
  assert.equal('pattern' in data, false, 'a pattern that was never looked at stays unknown');
});

test('without a known colour nothing is called new', () => {
  assert.doesNotMatch(verdict(0, 5, false).text, /Nothing like it/);
});

test('shop check leaves out what cannot be worn with it, and says nothing about an unknown colour', async () => {
  Object.assign(state, { items: ['jeans', 'trousers', 'sneakers', 'shirt', 'coat'].map((type) => item(type)) });
  answer = { type: 'trousers', colour: 'unknown', goesWith: [1, 2, 3, 4, 5] };
  const check = await stylist.checkPiece(new Blob(['x']));
  assert.deepEqual(check.goesWith.map(({ type }) => type), ['sneakers', 'shirt', 'coat']);
  assert.doesNotMatch(check.text, /Nothing like it/);
});

test('a pattern in another colour is another piece, an old piece without pattern may be the same', () => {
  const blue = cleanTags({ type: 'shirt', colour: 'white', colour2: 'blue', pattern: 'stripes' });
  assert.equal(similarItems(blue, [item('shirt', { ...blue, colour2: 'red' }), item('shirt', { colour: 'white' })]).length, 1);
});

test('what is over 100 pieces is named', () => {
  const { pieces, skipped } = readPieces({ items: [{ text: 'socks', type: 'socks', colour: 'black', count: 120 }] }, []);
  assert.deepEqual([pieces.length, skipped], [100, ['20 × socks']]);
});

test('a short-sleeved shirt gets a sweater in the cold, and long sleeves come back when nothing else suits', () => {
  const [short, sweater, jeans] = [item('shirt', { example: 'short-sleeve-shirt' }), item('sweater'), item('jeans')];
  assert.deepEqual(completeOutfit([short, jeans], [short, sweater, jeans], cold), [short, jeans, sweater]);
  const smart = { formality: 'smart-casual' };
  const all = [item('polo', smart), item('hoodie'), item('trousers', smart)];
  assert.deepEqual(suitable(all, { weather: cold, allowed: OCCASIONS.office, style: 'elegant' }), all);
});

test('pieces that never go together are only worn when there is nothing else', () => {
  const [polo, zip, trousers, joggers, knit, sneakers] = [
    item('polo'), item('sweater', { example: 'quarter-zip' }), item('trousers'), item('joggers'), item('sweater'), item('sneakers'),
  ];
  assert.deepEqual(completeOutfit([polo, trousers], [polo, zip, trousers], cold), [zip, trousers], 'no polo alone in the cold');
  const few = [knit, joggers, sneakers];
  const option = plainOutfit(few, cold, []);
  assert.equal(option.ids.length, 3);
  assert.equal(currentOption({ options: [option], rejected: [] }, few), option);
  assert.equal(rejectOption({ options: [option], rejected: [] }, option, few), null);
  assert.deepEqual(readOutfits({ outfits: [{ items: [1, 2, 3] }] }, few, cold), []);
});

test('a suit has its own jacket, and a winter coat stays home when it is mild, also as the only one', () => {
  const [suit, polo, blazer, jeans, puffer] = ['suit', 'polo', 'blazer', 'jeans', 'coat'].map((type) => item(type, type === 'coat' ? { warmth: 'warm' } : {}));
  assert.ok(!completeOutfit([suit, polo], [suit, polo, blazer], cold).includes(blazer));
  const day = { allowed: OCCASIONS.daily, style: 'casual' };
  const kept = (weather) => suitable([polo, jeans, puffer], { ...day, weather }).includes(puffer);
  assert.deepEqual([kept({ minC: 19, maxC: 23, rainChance: 80 }), kept({ minC: 8, maxC: 21, rainChance: 80 })], [false, true]);
});

test('frost, coats, slack clothes and smart styles', () => {
  assert.ok(weatherScore(item('jacket', { warmth: 'light' }), { minC: 2, maxC: 6 }) < 0.5);
  assert.equal(recencyScore(item('coat', { lastWorn: '2026-12-23' }), '2026-12-24'), 1);
  const day = { weather: { minC: 20, maxC: 24 }, allowed: OCCASIONS.office };
  assert.deepEqual(['sandals', 'tank-top', 'polo'].map((type) => suitsDay(item(type), day)), [false, false, true]);
  assert.equal(suitsDay(item('polo'), { ...day, style: 'elegant' }), false);
});

test('a swapped piece that suits less is shown, and rejecting looks at what suits', () => {
  const [tee, jeans, hoodie] = [item('t-shirt'), item('jeans'), item('hoodie')];
  const option = { ids: [hoodie.id, jeans.id] };
  assert.equal(currentOption({ options: [option], rejected: [] }, [tee, jeans, hoodie], [tee, jeans]), option);
  const plain = { ids: [tee.id, jeans.id] };
  assert.equal(rejectOption({ options: [plain], rejected: [] }, plain, [tee, jeans, hoodie], [tee, jeans]), null);
});

test('the same colour twice is one colour, snow is wet', () => {
  assert.equal(cleanTags({ colour: 'red', colour2: 'dark red' }).colour2, null);
  assert.equal(cleanWeather({ minC: -1, maxC: 1, sky: 'snow' }).rainChance, 80);
});

test('a half-made event is still removed later', async () => {
  state.items = [item('shirt', { needsIroning: true, washedOn: localDate() })];
  state.daily = {};
  createFails = true;
  await assert.rejects(reminder.syncReminder(), /offline/);
  state.items = [];
  assert.equal(reminder.reminderIsCurrent(), false);
});

test('after the last option the same pieces in another combination are shown', async () => {
  const [tee, jeans, a, b] = [item('t-shirt', { warmth: 'light' }), item('jeans', { warmth: 'light' }), item('sneakers', { warmth: 'light' }), item('boots', { warmth: 'light' })];
  state.settings = { ...state.settings, city: 'Oslo' };
  state.daily = { weather: { date: localDate(), city: 'Oslo', minC: 18, maxC: 22, rainChance: 0 } };
  state.items = [tee, jeans, a, b];
  await stylist.choose({ occasion: 'daily', style: 'casual' });
  answer = { outfits: [[tee, jeans, a], [tee, jeans, b]].map((outfit) => ({ items: outfit.map((one) => 1 + [tee, jeans, a, b].indexOf(one)), title: 'x' })) };
  await stylist.suggest();
  const shown = () => stylist.optionFor(stylist.todayPlan());
  const first = shown();
  await stylist.reject(first);
  assert.notDeepEqual(shown().ids, first.ids);
  await assert.rejects(stylist.reject(shown()), /Nothing else/);
  assert.ok(shown());
});

test('the question says which looks were turned down, and new clothes leave an outfit put together by hand alone', async () => {
  const [tee, polo] = ['t-shirt', 'polo'].map((type) => item(type, { warmth: 'light' }));
  state.items = [tee, polo, item('jeans'), item('trousers'), item('sneakers')];
  state.daily = { weather: { date: localDate(), city: 'Oslo', minC: 18, maxC: 22, rainChance: 0 } };
  delete docs['daily/today'];
  await stylist.choose({ occasion: 'daily', style: 'casual' });
  answer = new Error('busy');
  const shown = () => stylist.optionFor(stylist.todayPlan());
  for (let i = 0; i < 3; i++) {
    await stylist.suggest();
    await stylist.reject(shown());
  }
  await stylist.suggest();
  assert.match(asked, /never put these together again.*: \d \+ \d/);
  const piece = [tee, polo].find(({ id }) => shown().ids.includes(id));
  await stylist.swap(shown(), piece, piece === tee ? polo : tee, { title: 'Your mix', why: '', tip: '' });
  state.items = [...state.items, item('shirt', { warmth: 'light' })];
  assert.equal(stylist.hasNewClothes(stylist.todayPlan()), false);
  assert.equal(shown().title, 'Your mix');
});

test('undo after midnight explains itself', async () => {
  state.daily = {};
  delete docs['daily/today'];
  await assert.rejects(stylist.undoWear({ ids: [], before: {} }), /yesterday/);
});

test('ideas of another season and prices of nothing are left out', async () => {
  const tier = { name: 'low', max: 30 };
  state.daily = {};
  answer = { ideas: [{ piece: 'Belt', price: 20 }, { piece: 'Air', price: 0.4 }] };
  await stylist.findIdeas(tier);
  assert.deepEqual(stylist.savedIdeas(tier).map(({ piece }) => piece), ['Belt']);
  state.daily.shopping.low.season = 'another';
  assert.equal(stylist.savedIdeas(tier), null);
});

test('names on the page', async () => {
  const { label, titleOf } = await import('../app/ui.js');
  assert.deepEqual(['t-shirt', 'short-sleeve-shirt', 'light-blue button-up'].map(label), ['T-shirt', 'Short sleeve shirt', 'Light blue button-up']);
  assert.equal(titleOf({ name: 'Club X-24 jersey', type: 't-shirt' }), 'Club X-24 jersey');
});

test('the last occasion or budget cannot be removed', async () => {
  const { changeSetting } = await import('../app/store.js');
  await assert.rejects(changeSetting('occasions', () => ({})), /at least one/);
  await assert.rejects(changeSetting('budgets', () => []), /at least one/);
});

test('a failed answer keeps all outfits that came with advice', async () => {
  state.items = ['t-shirt', 'polo', 'jeans', 'shorts', 'sneakers'].map((type) => item(type, { warmth: 'light' }));
  state.settings = { ...state.settings, city: 'Oslo' };
  state.daily = { weather: { date: localDate(), city: 'Oslo', minC: 18, maxC: 22, rainChance: 0 } };
  delete docs['daily/today'];
  await stylist.choose({ occasion: 'daily', style: 'casual' });
  answer = { outfits: [{ items: [1, 3, 5] }, { items: [2, 4, 5] }] };
  await stylist.suggest();
  const count = () => stylist.lookFor(stylist.todayPlan()).options.length;
  const before = count();
  answer = new Error('busy');
  await stylist.suggest();
  assert.deepEqual([before, count()], [2, 2]);
});

test('a rejected piece that comes back is shown, though something unsuitable is still clean', async () => {
  const [tee, sweater, jeans] = [item('t-shirt', { warmth: 'light' }), item('sweater', { warmth: 'warm' }), item('jeans', { warmth: 'light' })];
  state.items = [tee, sweater, jeans];
  state.settings = { ...state.settings, city: 'Oslo' };
  state.daily = { weather: { date: localDate(), city: 'Oslo', minC: 20, maxC: 28, rainChance: 0 } };
  delete docs['daily/today'];
  await stylist.choose({ occasion: 'daily', style: 'casual' });
  answer = new Error('busy');
  await stylist.suggest();
  const [[key, look]] = Object.entries(state.daily.today.looks);
  state.daily.today.looks[key] = { ...look, rejected: [tee.id] };
  assert.deepEqual(stylist.optionFor(stylist.todayPlan())?.ids, [tee.id, jeans.id]);
});
