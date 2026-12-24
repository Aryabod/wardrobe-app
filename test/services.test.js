import test from 'node:test';
import assert from 'node:assert/strict';
import { localDate, nextSaturday } from '../app/core/dates.js';
import { fakePage, item } from './helpers.js';

const docs = {};
const ref = (path) => ({
  get: async () => ({ exists: path in docs, data: () => docs[path], metadata: { fromCache: false } }),
  set: async (data) => { docs[path] = structuredClone(data); },
});
let events = [];
const calls = [];
const calendar = {
  list_events: () => ({ events }),
  create_event: (input) => { events.push({ id: 'e1', ...input }); return { id: 'e1' }; },
  update_event: ({ eventId, ...input }) => Object.assign(events.find((e) => e.id === eventId), input),
  delete_event: ({ eventId }) => { events = events.filter((e) => e.id !== eventId); },
};
let answer;
const prompts = [];
const apis = {
  db: { doc: ref },
  mcp: { callTool: async (server, tool, input) => { calls.push(tool); return { payload: calendar[tool](input) }; } },
  sample: {
    limits: async () => ({ webSearch: true }),
    json: async (prompt, { cache }) => { assert.equal(cache, false, 'trying again asks again'); prompts.push(prompt); if (answer instanceof Error) throw answer; return answer; },
  },
};
globalThis.claude = { use: async (name) => apis[name] ?? null };

const store = await import('../app/store.js');
const { state } = store;
const reminder = await import('../app/reminder.js');
const stylist = await import('../app/stylist.js');

test('one calendar event follows the ironing list', async () => {
  const shirt = item('shirt', { colour: 'white', needsIroning: true, washedOn: localDate() });
  // Someone else's event with the same title is left alone.
  events = [{ id: 'other', summary: 'Ironing', description: 'mine' }];
  assert.equal(reminder.reminderIsCurrent(), true);
  state.items = [shirt];
  assert.equal(reminder.reminderIsCurrent(), false);
  await reminder.syncReminder();
  assert.equal(reminder.reminderIsCurrent(), true);
  assert.match(events[1].description, /white button-up/);
  assert.equal(events[1].startTime, `${nextSaturday(localDate())}T09:00:00`);

  state.items = [shirt, { ...shirt, id: 'b', colour: 'blue' }];
  await reminder.syncReminder();
  assert.equal(events.length, 2);
  assert.match(events[1].description, /blue button-up/);
  const before = reminder.wantedText();
  state.items = [shirt, { ...shirt, id: 'b', colour: 'olive' }];
  assert.notEqual(reminder.wantedText(), before);

  state.items = [];
  assert.equal(reminder.reminderIsCurrent(), false);
  await reminder.syncReminder();
  assert.deepEqual(events.map((e) => e.id), ['other']);
  assert.deepEqual(calls.filter((tool) => tool !== 'list_events'), ['create_event', 'update_event', 'delete_event']);
});

test('outfits are suggested, rejected, worn and dropped when the weather changes', async () => {
  state.items = ['shirt', 'sweater', 'jeans', 'sneakers'].map((type) => item(type, { formality: 'smart-casual' }));
  for (const { id, ...data } of state.items) docs[`items/${id}`] = data;
  answer = new Error('busy');
  await stylist.suggest();
  const plan = () => stylist.todayPlan();
  const first = stylist.optionFor(plan());
  assert.equal(first.title, 'Best match');
  assert.equal(first.plain, true, 'marked as picked without advice');
  assert.equal(first.issue.message, 'busy');

  await stylist.reject(first);
  assert.ok(stylist.lookFor(plan()).rejected.length);

  await stylist.wearOutfit(first);
  assert.deepEqual(stylist.wornFor(plan()).ids, first.ids);
  assert.ok(first.ids.every((id) => docs[`items/${id}`].wears === 1));

  await stylist.undoWear(stylist.wornFor(plan()));
  assert.equal(stylist.wornFor(plan()), undefined);
  assert.ok(first.ids.every((id) => docs[`items/${id}`].wears === 0 && !docs[`items/${id}`].lastWorn));

  state.settings = { ...state.settings, city: 'Oslo' };
  answer = { minC: 20, maxC: 25, rainChance: 0, sky: 'sun' };
  await stylist.lookUpWeather();
  assert.equal(stylist.savedWeather().maxC, 25);
  assert.equal(stylist.optionFor(plan()), undefined);
  assert.match(prompts.at(-1), /Oslo/);
  await assert.rejects((answer = {}, stylist.lookUpWeather()), /No forecast/);
  assert.equal(stylist.savedWeather().maxC, 25);
});

test('an outfit does not outlive its forecast when the next city has none', async () => {
  state.daily = { weather: state.daily.weather };
  delete docs['daily/today'];
  answer = new Error('busy');
  await stylist.suggest();
  assert.ok(stylist.optionFor(stylist.todayPlan()));
  state.settings = { ...state.settings, city: 'Bangkok' };
  assert.equal(stylist.savedWeather(), null);
  assert.equal(stylist.optionFor(stylist.todayPlan()), undefined);
  state.settings = { ...state.settings, city: 'Oslo' };
  assert.ok(stylist.optionFor(stylist.todayPlan()));
});

test('clothes added later ask for a new outfit, but not when they do not suit the day', async () => {
  const plan = () => stylist.todayPlan();
  assert.equal(stylist.hasNewClothes(plan()), false);
  state.items = [...state.items, item('shorts', { formality: 'very-casual' })];
  assert.equal(stylist.hasNewClothes(plan()), false);
  state.items = [...state.items, item('shirt', { formality: 'smart-casual', warmth: 'light' })];
  assert.equal(stylist.hasNewClothes(plan()), true);
  await stylist.suggest();
  assert.equal(stylist.hasNewClothes(plan()), false);
});

test('when some wears cannot be saved, the outfit is kept, can be saved again and undone', async () => {
  state.items = ['shirt', 'jeans', 'sneakers'].map((type) => item(type, { formality: 'smart-casual' }));
  const keep = () => { for (const { id, ...data } of state.items) docs[`items/${id}`] = data; };
  const load = () => { state.items = state.items.map(({ id }) => ({ ...docs[`items/${id}`], id })); };
  keep();
  await stylist.suggest();
  const option = stylist.optionFor(stylist.todayPlan());
  const jeans = `items/${state.items[1].id}`;
  const kept = docs[jeans];
  delete docs[jeans];
  await assert.rejects(stylist.wearOutfit(option), /Save again/);
  docs[jeans] = kept;
  load();
  const worn = stylist.wornFor(stylist.todayPlan());
  assert.deepEqual(stylist.unsavedWears(worn), [state.items[1].id]);
  await stylist.saveWears(stylist.unsavedWears(worn));
  load();
  assert.deepEqual(state.items.map((i) => i.wears), [1, 1, 1]);

  // Looking at another occasion does not lose what was worn.
  const { occasion } = stylist.todayPlan();
  const other = Object.keys(state.settings.occasions).find((name) => name !== occasion);
  await stylist.choose({ occasion: other });
  assert.equal(stylist.wornFor(stylist.todayPlan()), undefined);
  await stylist.choose({ occasion });
  await stylist.undoWear(stylist.wornFor(stylist.todayPlan()));
  load();
  assert.deepEqual(state.items.map((i) => i.wears), [0, 0, 0]);
});

test('undo keeps the wear of a piece that another outfit of today also has', async () => {
  const [shirt, polo, jeans] = ['shirt', 'polo', 'jeans'].map((type) => item(type));
  state.items = [shirt, polo, jeans];
  for (const { id, ...data } of state.items) docs[`items/${id}`] = data;
  const load = () => { state.items = state.items.map(({ id }) => ({ ...docs[`items/${id}`], id })); };
  const wears = () => state.items.map((i) => i.wears ?? 0);
  const [first, second] = Object.keys(state.settings.occasions);
  const undo = async (occasion) => {
    await stylist.choose({ occasion });
    await stylist.undoWear(stylist.wornFor(stylist.todayPlan()));
    load();
  };
  for (const order of [[first, second], [second, first]]) {
    for (const [occasion, top] of [[first, shirt], [second, polo]]) {
      await stylist.choose({ occasion });
      await stylist.wearOutfit({ ids: [top.id, jeans.id], title: '' });
      load();
    }
    assert.deepEqual(wears(), [1, 1, 1]);
    await undo(order[0]);
    assert.equal(wears()[2], 1);
    await undo(order[1]);
    assert.deepEqual(wears(), [0, 0, 0]);
  }
  await stylist.choose({ occasion: first });
});

test('undo of a second outfit takes back the wear after a wash in between', async () => {
  const [shirt, jeans] = ['shirt', 'jeans'].map((type) => item(type));
  state.items = [shirt, jeans];
  for (const { id, ...data } of state.items) docs[`items/${id}`] = data;
  const load = () => { state.items = state.items.map(({ id }) => ({ ...docs[`items/${id}`], id })); };
  const [first, second] = Object.keys(state.settings.occasions);
  for (const occasion of [first, second]) {
    await stylist.choose({ occasion });
    await store.washItems([shirt.id]);
    load();
    await stylist.wearOutfit({ ids: [shirt.id, jeans.id], title: '' });
    load();
  }
  assert.deepEqual(state.items.map((i) => [i.wears, i.totalWears]), [[1, 2], [1, 1]]);
  await stylist.undoWear(stylist.wornFor(stylist.todayPlan()));
  load();
  assert.deepEqual(state.items.map((i) => [i.wears, i.totalWears]), [[0, 1], [1, 1]]);
  await stylist.choose({ occasion: first });
  await stylist.undoWear(stylist.wornFor(stylist.todayPlan()));
});

test('undo after a wash leaves the wear that came later', async () => {
  const jeans = item('jeans', { wears: 2, totalWears: 2, lastWorn: '2026-01-02' });
  const path = `items/${jeans.id}`;
  const load = () => { state.items = [{ ...docs[path], id: jeans.id }]; };
  const { id, ...data } = jeans;
  docs[path] = data;
  load();
  delete docs['daily/today'];
  state.daily = {};
  await stylist.wearOutfit({ ids: [id], title: '' });
  load();
  await store.washItems([id]);
  await store.wearItem(id);
  load();
  await stylist.undoWear(stylist.wornFor(stylist.todayPlan()));
  assert.equal(docs[path].wears, 1);
});

test('"Not this" keeps finding outfits in a big wardrobe', async () => {
  const smart = { formality: 'smart-casual' };
  state.items = [...Array.from({ length: 14 }, () => item('t-shirt', smart)), item('jeans', smart), item('sneakers', smart)];
  answer = new Error('busy');
  for (let i = 0; i < 20; i++) {
    if (!stylist.optionFor(stylist.todayPlan())) await stylist.suggest();
    const option = stylist.optionFor(stylist.todayPlan());
    assert.ok(option, `after ${i} times`);
    await stylist.reject(option);
  }
});

test('shopping ideas stay within the budget', async () => {
  answer = { ideas: [{ piece: 'belt', price: 20 }, { piece: 'watch', price: 500 }, null] };
  await stylist.findIdeas({ name: 'low', max: 30 });
  assert.deepEqual(state.daily.shopping.low.ideas.map((idea) => idea.piece), ['belt']);
});

test('shopping ideas follow the forecast and say what a piece adds', async () => {
  const before = [state.items, state.settings, state.daily];
  const all = { formality: 'casual', seasons: [] };
  state.items = ['t-shirt', 'polo', 'shirt', 'jeans', 'shorts', 'sneakers'].map((type) => item(type, all));
  state.settings = { ...state.settings, city: 'Testville', occasions: { uni: ['casual'] } };
  state.daily = { weather: { city: 'Testville', date: localDate(), minC: 24, maxC: 33, rainChance: 0 } };
  // No warm coat needed in the heat, and ideas also come when no basics are missing.
  assert.deepEqual(stylist.gapsNow(), []);
  answer = { ideas: [{ piece: 'linen shirt', price: 20, newOutfits: 4.2 }, { piece: 'watch', price: 25, newOutfits: 'many' }] };
  await stylist.findIdeas({ name: 'low', max: 30 });
  assert.deepEqual(state.daily.shopping.low.ideas.map((idea) => idea.newOutfits), [4, 0]);
  assert.match(prompts.at(-1), /enough basics[^]*Season: summer\nWeather: 24 to 33°C/);
  [state.items, state.settings, state.daily] = before;
});

test('changing what an occasion means asks for a new outfit', async () => {
  state.items = ['shirt', 'jeans', 'sneakers'].map((type) => item(type));
  answer = new Error('busy');
  await stylist.suggest();
  assert.ok(stylist.optionFor(stylist.todayPlan()));
  const { occasion } = stylist.todayPlan();
  const mean = (level) => { state.settings = { ...state.settings, occasions: { ...state.settings.occasions, [occasion]: [level] } }; };
  mean('formal');
  assert.equal(stylist.optionFor(stylist.todayPlan()), undefined);
  // Also when it changes before the answer is there.
  const asking = stylist.suggest();
  mean('casual');
  await asking;
  assert.equal(stylist.optionFor(stylist.todayPlan()), undefined);
  mean('formal');
  assert.ok(stylist.optionFor(stylist.todayPlan()), 'kept for what it was picked for');
});

test('a piece in a shop is compared with what is owned', async () => {
  globalThis.createImageBitmap = async () => ({ width: 10, height: 10, close() {} });
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (done) => done(new Blob(['x'])) }),
  };
  const [navy, white] = [item('jeans', { colour: 'navy' }), item('t-shirt', { colour: 'white' })];
  state.items = [navy, white];
  answer = { type: 'jeans', colour: 'navy', goesWith: [2, 2, 9], why: ' Useful. ' };
  const twin = await stylist.checkPiece(new Blob(['x']));
  assert.deepEqual([twin.similar, twin.goesWith, twin.title, twin.why], [[navy], [white], 'Think twice', 'Useful.']);
  answer = { type: 'coat', colour: 'black', goesWith: 'none' };
  assert.equal((await stylist.checkPiece(new Blob(['x']))).title, 'Hard to combine');
  state.items = [item('coat', { example: 'long-coat' })];
  answer = { type: 'coat', colour: 'black', picture: 'puffer' };
  assert.equal((await stylist.checkPiece(new Blob(['x']))).similar.length, 0, 'a puffer is not a long coat');
  assert.match(prompts.at(-1), /- coat: long-coat, puffer/);
  answer = { type: 'car' };
  await assert.rejects(stylist.checkPiece(new Blob(['x'])), /No piece/);
});

test('the page finds outfits by itself, starts over after all were rejected, and never asks forever', async () => {
  let looks = 0;
  const { made, element } = fakePage();
  const last = (start) => made.findLast((el) => el.textContent?.startsWith(start));
  const note = () => last('Picked without')?.textContent;
  globalThis.location = { hash: '' };
  globalThis.document = {
    createElement: element,
    createElementNS: element,
    getElementById: () => { if (++looks > 200) throw new Error('It asks forever'); return element(); },
  };
  const today = await import('../app/views/today.js');
  const settle = () => { looks = 0; today.prepare(); return new Promise((resolve) => { setTimeout(resolve, 20); }); };
  const option = () => stylist.optionFor(stylist.todayPlan());
  const smart = { formality: 'smart-casual' };
  const [top, second, jeans] = ['shirt', 'polo', 'jeans'].map((type) => item(type, smart));
  answer = new Error('busy');
  Object.assign(state, { ready: true, items: [top, second, jeans], settings: { ...state.settings, city: '' } });
  // The same mild day in every season.
  state.daily = { ...state.daily, weather: { date: localDate(), city: '', minC: 12, maxC: 18, rainChance: 0, sky: 'sun' } };
  await stylist.choose({ occasion: 'daily', looks: {}, worn: {} });
  for (let i = 0; i < 8; i++) {
    await settle();
    assert.ok(option(), `after ${i} times`);
    await stylist.reject(option());
  }

  state.items = [top, jeans];
  await stylist.choose({ looks: {} });
  await settle();
  assert.ok(option());
  assert.equal(note(), 'Picked without styling advice. busy');
  // Another outfit fails for another reason, which says nothing about this one.
  answer = new Error('offline');
  await stylist.choose({ occasion: 'office' });
  await settle();
  assert.equal(note(), 'Picked without styling advice. offline');
  await stylist.choose({ occasion: 'daily' });
  await settle();
  today.renderToday();
  assert.equal(note(), 'Picked without styling advice. busy');
  // Asking again keeps the outfit when it fails, and gets advice when it works.
  const askAgain = async (next) => {
    answer = next;
    looks = 0;
    const button = last('Ask again');
    made.length = 0;
    await button.onclick();
  };
  await askAgain(new Error('still busy'));
  assert.equal(note(), 'Picked without styling advice. still busy');
  await askAgain({ outfits: [{ items: [1, 2], title: 'Advised' }] });
  assert.ok(last('Advised'));
  assert.deepEqual([note(), last('Ask again')], [undefined, undefined]);
  // The only top turns out to be a belt, and then trousers are added.
  state.items = [{ ...top, type: 'belt' }, jeans, item('trousers', smart)];
  assert.ok(stylist.hasNewClothes(stylist.todayPlan()));
  await settle();
  assert.ok(looks < 20);
  state.ready = false;
});
