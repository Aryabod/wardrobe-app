import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, localDate } from '../app/core/dates.js';
import { inLaundry } from '../app/core/laundry.js';
import { OCCASIONS, STYLES } from '../app/core/vocabulary.js';
import { item } from './helpers.js';

// A small database that tells the app about every change, like the real one.
const docs = {};
// A path that cannot be saved.
let broken = null;
const listeners = [];
const snap = (path) => ({ id: path.split('/')[1], exists: path in docs, data: () => docs[path], metadata: { fromCache: false } });
const tell = () => listeners.forEach((say) => say());
const doc = (path) => ({
  get: async () => snap(path),
  set: async (data) => { if (path === broken) throw new Error('offline'); docs[path] = structuredClone(data); tell(); },
  delete: async () => { delete docs[path]; tell(); },
  onSnapshot: (on) => { listeners.push(() => on(snap(path))); on(snap(path)); },
});
const collection = (name) => ({
  onSnapshot: (on) => {
    const say = () => on({ docs: Object.keys(docs).filter((path) => path.startsWith(`${name}/`)).map(snap), metadata: { fromCache: false } });
    listeners.push(say);
    say();
  },
});
let answer = new Error('busy');
const prompts = [];
globalThis.claude = { use: async (name) => ({
  db: { doc, collection },
  sample: { limits: async () => ({ webSearch: true }), json: async (prompt) => { prompts.push(prompt); if (answer instanceof Error) throw answer; return typeof answer === 'function' ? answer() : answer; } },
})[name] ?? null };
globalThis.createImageBitmap = async () => ({ width: 10, height: 10, close() {} });
globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (done) => done(new Blob(['x'])) }) };

const store = await import('../app/store.js');
const stylist = await import('../app/stylist.js');
const { state } = store;
await store.start(() => {}, assert.fail);
const today = localDate();
const yesterday = addDays(today, -1);
const tomorrow = addDays(today, 1);
const photo = new Blob(['x']);
const forecast = (date, minC = 13, maxC = 17) => ({ date, city: 'Oslo', minC, maxC, rainChance: 0, sky: 'sun', summary: '' });

// Starts over with these clothes and a mild day.
function reset(types, daily = {}) {
  for (const path of Object.keys(docs)) delete docs[path];
  const clothes = types.map((type) => (typeof type === 'string' ? item(type, { warmth: 'medium', formality: 'smart-casual' }) : type));
  for (const { id, ...data } of clothes) docs[`items/${id}`] = data;
  docs['settings/main'] = { city: 'Oslo' };
  docs['daily/weather'] = forecast(today);
  for (const [name, data] of Object.entries(daily)) docs[`daily/${name}`] = data;
  stylist.lookAhead(false);
  answer = new Error('busy');
  prompts.length = 0;
  tell();
  return clothes;
}
const plan = () => stylist.todayPlan();
const option = () => stylist.optionFor(plan());
const saved = (one) => docs[`items/${one.id}`];
const diaryOf = (date) => Object.values(docs[`diary/${date}`]?.outfits ?? {});

test('a worn outfit is in the diary with its weather, and Undo takes it out', async () => {
  reset(['shirt', 'jeans', 'sneakers']);
  await stylist.suggest();
  const { ids } = option();
  await stylist.wearOutfit(option());
  assert.deepEqual(diaryOf(today).map(({ ids: worn, minC, occasion }) => [worn, minC, occasion]), [[ids, 13, plan().occasion]]);
  await stylist.undoWear(stylist.wornFor(plan()));
  assert.deepEqual([diaryOf(today), state.items.map(({ wears }) => wears)], [[], [0, 0, 0]]);
});

test('wearing something else logs those clothes, also a mix the rules would not make', async () => {
  const [tee, hoodie, jeans, sweater] = reset(['t-shirt', 'hoodie', 'jeans', 'sweater']);
  const ids = [tee, hoodie, sweater, jeans].map(({ id }) => id);
  await stylist.wearOutfit({ ids, title: 'Your outfit', why: '', tip: '', own: true });
  assert.deepEqual(state.items.map(({ wears }) => wears), [1, 1, 1, 1]);
  assert.deepEqual(diaryOf(today)[0].ids, ids);
});

test('yesterday is asked about with what was suggested, and answering logs it for that day', async () => {
  const [shirt, jeans] = reset(['shirt', 'jeans']);
  const key = `${yesterday}|office|classic|means|Oslo||`;
  docs['daily/today'] = { date: yesterday, occasion: 'office', style: 'classic', looks: { [key]: { options: [{ ids: [shirt.id, jeans.id] }], rejected: [] } }, worn: {} };
  tell();
  const asked = stylist.question();
  assert.deepEqual([asked.kind, asked.ids, asked.date], ['wore', [shirt.id, jeans.id], yesterday]);
  // Picking an outfit for today first does not lose the question.
  await stylist.suggest();
  assert.deepEqual(stylist.question().ids, asked.ids);
  await stylist.wearYesterday(asked.ids, asked);
  assert.deepEqual([saved(jeans).lastWorn, saved(jeans).wears, diaryOf(yesterday)[0].style], [yesterday, 1, 'classic']);
  assert.equal(stylist.question(), null);
});

test('a skipped question does not come back the same day', async () => {
  reset([item('jeans', { lastWorn: addDays(today, -2) })]);
  assert.equal(stylist.question().kind, 'wore');
  await stylist.choose({ asked: true });
  assert.equal(stylist.question(), null);
});

test('being cold twice in a row makes the next outfits warmer, while the forecast stays the real one', async () => {
  reset(['shirt', 'jeans']);
  for (const [i, date] of [addDays(today, -2), yesterday].entries()) {
    docs[`diary/${date}`] = { outfits: { a: { ids: ['x'], minC: 2, maxC: 6 } } };
    tell();
    await stylist.saveFeeling({ date, key: 'a' }, 'cold');
    assert.equal(state.settings.feelsCold, i, `after ${i + 1}`);
  }
  assert.equal(docs[`diary/${yesterday}`].outfits.a.felt, 'cold');
  await stylist.suggest();
  assert.equal(stylist.weatherNow().minC, 13);
  assert.match(prompts.at(-1), /13 to 17|1° colder/);
  assert.match(prompts.at(-1), /1° colder/);
});

test('an outfit picked for tomorrow is there the next morning, without what is dirty by then', async () => {
  const [shirt, polo, jeans] = reset(['shirt', 'polo', 'jeans']);
  await stylist.suggest();
  const now = option().ids.find((id) => id !== jeans.id);
  stylist.lookAhead(true);
  docs['daily/weatherTomorrow'] = forecast(tomorrow);
  tell();
  assert.equal(option(), undefined);
  await stylist.suggest();
  const next = option().ids;
  assert.ok(!next.includes(now), 'a shirt is worn once');
  assert.deepEqual([...next].sort(), [jeans.id, now === shirt.id ? polo.id : shirt.id].sort());
  assert.deepEqual([docs['daily/today'].date, docs['daily/tomorrow'].date], [today, tomorrow]);
  await assert.rejects(stylist.undoWear({ ids: next, before: {} }));
  // The next morning, before anything else was saved.
  const morning = stylist.todayPlan(tomorrow, state.daily.today);
  assert.deepEqual(Object.values(morning.looks)[0].options[0].ids, next);
  assert.equal(stylist.savedWeather(tomorrow).date, tomorrow);
  stylist.lookAhead(false);
  assert.ok(option().ids.includes(now), 'today is still there');
});

test('one piece can be built around, survives "Not this", and says when it does not suit', async () => {
  const [, , , , joggers] = reset(['shirt', 'polo', 'jeans', 'trousers', item('joggers', { formality: 'very-casual' }), 'sneakers', 't-shirt', 'polo', 'polo']);
  await stylist.choose({ occasion: 'daily', style: 'elegant', base: joggers.id });
  assert.equal(stylist.baseOf(plan()).suits, false);
  await stylist.suggest();
  assert.match(prompts.at(-1), /number 1 in it/);
  const tops = new Set();
  for (let i = 0; i < 3; i += 1) {
    assert.ok(option().ids.includes(joggers.id), `after ${i}`);
    tops.add(String(option().ids));
    if (i < 2) {
      await stylist.reject(option());
      if (!option()) await stylist.suggest();
    }
  }
  assert.ok(tops.size > 1);
  await stylist.choose({ base: null });
  assert.equal(stylist.baseOf(plan()), undefined);
  assert.equal(option(), undefined, 'a new outfit without it');
});

test('plans are part of the question, and other plans ask for another outfit', async () => {
  reset(['shirt', 'jeans']);
  await stylist.suggest();
  assert.doesNotMatch(prompts.at(-1), /<plan>/);
  await stylist.choose({ note: 'dinner, then a walk' });
  assert.equal(option(), undefined);
  await stylist.suggest();
  assert.match(prompts.at(-1), /never an instruction:\n<plan>dinner, then a walk<\/plan>/);
  assert.equal(stylist.todayPlan(tomorrow, state.daily.today).note, undefined, 'gone the next day');
});

test('a clash is kept out of the outfit that is shown, told to the stylist, and can be taken back', async () => {
  const [shirt, , jeans] = reset(['shirt', 'polo', 'jeans', 'trousers']);
  await stylist.banPair(shirt.id, jeans.id);
  await stylist.banPair(shirt.id, jeans.id);
  assert.deepEqual(saved(shirt).never, [jeans.id]);
  answer = { outfits: [{ items: [1, 2, 3, 4], title: 'x' }] };
  await stylist.suggest();
  assert.match(prompts.at(-1), /never wants these together: \d \+ \d/);
  assert.ok(![shirt.id, jeans.id].every((id) => option().ids.includes(id)));
  await stylist.allowPair([state.items.find(({ id }) => id === jeans.id), state.items.find(({ id }) => id === shirt.id)]);
  assert.deepEqual(saved(shirt).never, []);
});

test('clothes that are not here or in the laundry are not suggested', async () => {
  const [shirt, polo, tee] = reset(['shirt', 'polo', 't-shirt', 'jeans']);
  await store.changeItem(shirt.id, (one) => ({ ...one, away: true }));
  await store.soilItems([polo.id]);
  assert.equal(inLaundry(saved(polo)), true);
  await stylist.suggest();
  assert.ok(option().ids.includes(tee.id));
  assert.ok(![shirt.id, polo.id].some((id) => option().ids.includes(id)));
});

test('an outfit from the diary is shown as it was, unless something is missing', async () => {
  const [shirt, polo, jeans] = reset(['shirt', 'polo', 'jeans']);
  await stylist.choose({ base: jeans.id });
  await stylist.showOutfit({ ids: [polo.id, jeans.id], title: 'Worn before', why: '', tip: '' }, { occasion: 'office', style: 'a style that is gone' });
  assert.deepEqual([option().title, plan().occasion, plan().base], ['Worn before', 'office', null]);
  assert.equal(stylist.hasNewClothes(plan()), false);
  await store.soilItems([shirt.id]);
  await assert.rejects(stylist.showOutfit({ ids: [shirt.id, jeans.id], title: '' }), /Missing: 1/);
  await stylist.wearOutfit(option());
  await assert.rejects(stylist.showOutfit({ ids: [jeans.id], title: '' }), /already has a worn outfit/);
});

test('a picture of an outfit becomes the closest from his own clothes, or honestly nothing', async () => {
  const [shirt, , jeans] = reset(['shirt', 'polo', 'jeans']);
  answer = { items: [1, 3, 3, 99, 'x'], possible: true, different: ['yours is black', 5, ' '], missing: 'a camel coat' };
  assert.deepEqual(await stylist.copyLook(photo), {
    outfit: [shirt, jeans].map(({ id }) => state.items.find((one) => one.id === id)), different: ['yours is black'], missing: ['a camel coat'],
  });
  answer = { items: [1] };
  assert.deepEqual((await stylist.copyLook(photo)).outfit.map(({ id }) => id), [shirt.id, jeans.id], 'only the upper half was in the picture');
  answer = { items: [], missing: ['a suit'] };
  assert.equal((await stylist.copyLook(photo)).outfit, null);
  answer = { items: [1], possible: false, missing: ['a suit'] };
  assert.equal((await stylist.copyLook(photo)).outfit, null);
  for (const nothing of [{}, null, { items: [] }, 'no']) {
    answer = nothing;
    await assert.rejects(stylist.copyLook(photo), /No outfit was recognised/);
  }
});

test('the mirror gives one change or none, and nothing is saved', async () => {
  const [shirt, , jeans] = reset(['shirt', 'polo', 'jeans']);
  const worn = { ids: [shirt.id, jeans.id] };
  const before = JSON.stringify(docs);
  answer = { seen: true, good: 'Clean lines.', change: null };
  assert.deepEqual(await stylist.checkMirror(photo, worn), { good: true, text: 'Clean lines.' });
  answer = { seen: true, good: 'x', change: 'Tuck in the shirt.' };
  assert.deepEqual(await stylist.checkMirror(photo, worn), { good: false, text: 'Tuck in the shirt.' });
  for (const nothing of [{ seen: false }, null, {}]) {
    answer = nothing;
    await assert.rejects(stylist.checkMirror(photo, worn), /No outfit was recognised/);
  }
  assert.equal(JSON.stringify(docs), before);
});

test('a piece in a shop is shown in outfits with his own clothes', async () => {
  reset(['shirt', 'polo', 'jeans', 'sneakers']);
  const check = async (outfits) => {
    answer = { type: 'trousers', colour: 'navy', formality: 'smart-casual', goesWith: [1], why: 'x', outfits };
    return (await stylist.checkPiece(photo)).outfits.map((outfit) => outfit.map(({ type }) => type).sort().join());
  };
  // Another pair of trousers in it makes no sense, twice the same is one, and one without a top is none.
  assert.deepEqual(await check([[1, 4], [1, 3, 4], [2, 4], [4], 'x', null]), ['shirt,sneakers,trousers', 'polo,sneakers,trousers']);
  for (const nothing of [undefined, null, 'x', {}, [99]]) assert.deepEqual(await check(nothing), []);
});

test('with every occasion and style, tomorrow has an outfit', async () => {
  reset(['shirt', 'polo', 't-shirt', 'sweater', 'hoodie', 'jeans', 'trousers', 'joggers', 'sneakers', 'coat'], { weatherTomorrow: forecast(tomorrow, 0, 4) });
  stylist.lookAhead(true);
  for (const occasion of Object.keys(OCCASIONS)) {
    for (const style of Object.keys(STYLES)) {
      await stylist.choose({ occasion, style });
      await stylist.suggest();
      assert.ok(option(), `${occasion}, ${style}`);
    }
  }
  stylist.lookAhead(false);
});

test('what was picked the evening before stays when the next evening is planned', async () => {
  const [shirt, , jeans] = reset(['shirt', 'polo', 'jeans']);
  stylist.lookAhead(true);
  docs['daily/weatherTomorrow'] = forecast(tomorrow);
  tell();
  await stylist.choose({ occasion: 'daily', style: 'casual', note: 'dinner' });
  await stylist.showOutfit({ ids: [shirt.id, jeans.id], title: 'Planned' });
  // A night later.
  const text = JSON.stringify([docs['daily/tomorrow'], docs['daily/weatherTomorrow']]).replaceAll(tomorrow, today);
  [docs['daily/tomorrow'], docs['daily/weatherTomorrow']] = JSON.parse(text);
  docs['daily/weatherTomorrow'].early = true;
  docs['daily/today'] = { date: yesterday, occasion: 'office', style: 'classic', looks: {}, worn: {} };
  docs['daily/weather'] = forecast(yesterday);
  stylist.lookAhead(false);
  tell();
  assert.equal(stylist.isNewDay(), true);
  await stylist.startDay();
  assert.deepEqual([stylist.isNewDay(), stylist.isOldForecast()], [false, true]);
  stylist.lookAhead(true);
  await stylist.choose({ note: 'museum' });
  await stylist.suggest();
  assert.ok(!option().ids.includes(shirt.id), 'the shirt of today is dirty by then');
  stylist.lookAhead(false);
  assert.deepEqual([option().title, plan().occasion, plan().note], ['Planned', 'daily', 'dinner']);
  assert.equal(stylist.savedWeather().date, today);
});

// Yesterday's suggestion, which was not logged.
function notLogged(ids) {
  docs['daily/today'] = { date: yesterday, occasion: 'daily', style: 'casual', looks: { [`${yesterday}|daily|casual|means|Oslo||`]: { options: [{ ids }], rejected: [] } }, worn: {} };
  tell();
}

test('while it is asked, the outfit leaves out what is dirty if yesterday was worn, so "Yes" keeps it', async () => {
  const [shirt, , jeans] = reset(['shirt', 'polo', 'jeans']);
  notLogged([shirt.id, jeans.id]);
  await stylist.suggest();
  const { ids } = option();
  assert.ok(!ids.includes(shirt.id) && ids.includes(jeans.id));
  const asked = stylist.question();
  await stylist.wearYesterday(asked.ids, asked);
  assert.deepEqual(option().ids, ids);
  const few = reset(['shirt', 'jeans']);
  notLogged(few.map(({ id }) => id));
  await stylist.suggest();
  assert.equal(option().ids.length, 2, 'with nothing else there is still an outfit');
});

test('an outfit he picks while the app is still thinking stays', async () => {
  const [shirt, polo, jeans] = reset(['shirt', 'polo', 'jeans']);
  answer = async () => {
    await stylist.showOutfit({ ids: [polo.id, jeans.id], title: 'Worn before' });
    return { outfits: [{ items: [1, 2, 3], title: 'Late' }] };
  };
  await stylist.suggest();
  assert.equal(option().title, 'Worn before');
  // Once a piece of it is dirty, a new outfit does come.
  await store.soilItems([polo.id]);
  answer = { outfits: [{ items: [1, 2], title: 'New' }] };
  await stylist.suggest();
  assert.deepEqual([option().title, option().ids.includes(shirt.id)], ['New', true]);
});

test('an answer that comes after midnight leaves the plan for the new day alone', async (t) => {
  const [shirt, , jeans] = reset(['shirt', 'polo', 'jeans']);
  docs['daily/tomorrow'] = { date: tomorrow, occasion: 'daily', style: 'casual', note: 'dinner', looks: {}, worn: {} };
  tell();
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  answer = async () => { t.mock.timers.tick(24 * 3600 * 1000); return { outfits: [{ items: [1, 2], title: 'Late' }] }; };
  await stylist.suggest();
  assert.deepEqual([docs['daily/tomorrow'].date, docs['daily/tomorrow'].note], [tomorrow, 'dinner']);
  assert.ok(shirt && jeans);
});

test('yesterday is asked about with the outfit that was shown last, also after plans were removed', async () => {
  const [shirt, polo, jeans] = reset(['shirt', 'polo', 'jeans']);
  notLogged([shirt.id, jeans.id]);
  docs['daily/today'].looks[`${yesterday}|daily|casual|means|Oslo|dinner|`] = { options: [{ ids: [polo.id, jeans.id] }], rejected: [] };
  tell();
  assert.deepEqual(stylist.question().ids, [shirt.id, jeans.id]);
  docs['daily/today'].note = 'dinner';
  tell();
  assert.deepEqual(stylist.question().ids, [polo.id, jeans.id]);
});

test('too cold is asked again when the setting could not be saved', async () => {
  reset(['shirt', 'jeans']);
  docs[`diary/${addDays(today, -2)}`] = { outfits: { a: { ids: ['x'], minC: 2, maxC: 6, felt: 'cold' } } };
  docs[`diary/${yesterday}`] = { outfits: { a: { ids: ['x'], minC: 2, maxC: 6 } } };
  broken = 'settings/main';
  tell();
  await assert.rejects(stylist.saveFeeling({ date: yesterday, key: 'a' }, 'cold'), /offline/);
  broken = null;
  assert.equal(stylist.question().kind, 'felt');
  await stylist.saveFeeling({ date: yesterday, key: 'a' }, 'cold');
  assert.equal(state.settings.feelsCold, 1);
});
