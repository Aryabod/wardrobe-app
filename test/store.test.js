import test from 'node:test';
import assert from 'node:assert/strict';
import { fakePage } from './helpers.js';

const docs = {};
let offline = false;
let stale = null;
let failing = '';
const ref = (path) => ({
  id: path.split('/').at(-1),
  get: async () => (stale ? { exists: true, data: () => stale, metadata: { fromCache: true } } : {
    exists: !offline && path in docs,
    data: () => (offline ? undefined : docs[path]),
    metadata: { fromCache: offline },
  }),
  set: async (data) => {
    if (failing === 'before') throw new Error('not saved');
    docs[path] = structuredClone(data);
    if (failing === 'after') throw new Error('no answer');
  },
  delete: async () => { delete docs[path]; },
});
let answer;
const deleted = [];
const apis = {
  db: { doc: ref, collection: (path) => ({ doc: (id = 'new') => ref(`${path}/${id}`) }) },
  sample: { json: async (prompt, { cache }) => { assert.equal(cache, false, 'trying again asks again'); if (answer instanceof Error) throw answer; return answer; } },
  assets: { upload: async () => ({ id: 'photo1' }), delete: async (id) => { deleted.push(id); } },
};
globalThis.claude = { use: async (name) => apis[name] ?? null };
globalThis.createImageBitmap = async () => ({ width: 10, height: 10, close() {} });
globalThis.document = {
  createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (done) => done(new Blob(['x'])) }),
};

const store = await import('../app/store.js');

test('quick changes to one item are not lost', async () => {
  docs['items/a'] = { type: 'jeans', wears: 0 };
  await Promise.all([
    store.changeItem('a', (i) => ({ ...i, colour: 'blue' })),
    store.changeItem('a', (i) => ({ ...i, warmth: 'light' })),
    store.wearItem('a'),
  ]);
  const { colour, warmth, wears } = docs['items/a'];
  assert.deepEqual({ colour, warmth, wears }, { colour: 'blue', warmth: 'light', wears: 1 });
});

test('a failed change does not block the next one', async () => {
  await assert.rejects(store.changeItem('gone', (i) => i), /deleted/);
  docs['items/gone'] = {};
  await store.changeItem('gone', () => ({ type: 'hat' }));
  assert.equal(docs['items/gone'].type, 'hat');
});

test('settings start from the defaults and are not wiped offline', async () => {
  await store.changeSetting('styles', (styles) => [...styles, 'rugged']);
  assert.ok(docs['settings/main'].styles.includes('casual'));
  assert.ok(docs['settings/main'].styles.includes('rugged'));
  const before = structuredClone(docs['settings/main']);
  offline = true;
  await assert.rejects(store.changeSetting('city', () => 'Oslo'), { code: 'unavailable' });
  offline = false;
  assert.deepEqual(docs['settings/main'], before);
});

test('an old copy on this device never replaces what is stored', async () => {
  docs['items/old'] = { type: 'jeans', wears: 3 };
  stale = { type: 'jeans', wears: 1 };
  await assert.rejects(store.changeItem('old', (i) => ({ ...i, colour: 'blue' })), { code: 'unavailable' });
  stale = null;
  assert.deepEqual(docs['items/old'], { type: 'jeans', wears: 3 });
});

test('a photo is deleted only when its item was really not saved', async () => {
  failing = 'after';
  assert.equal(await store.savePhotoRow('items', 'kept', new Blob(['x']), {}), 'kept');
  assert.deepEqual([docs['items/kept'].photo, deleted.length], ['photo1', 0]);
  failing = 'before';
  await assert.rejects(store.savePhotoRow('items', 'lost', new Blob(['x']), {}), /not saved/);
  failing = '';
  assert.deepEqual(deleted.splice(0), ['photo1']);
});

test('a piece worn again without a wash is good for one more wear', async () => {
  docs['items/r1'] = { type: 'jeans', wears: 4 };
  docs['items/r2'] = { type: 't-shirt', wears: 1 };
  docs['items/r3'] = { type: 'jeans', wears: 1 };
  assert.equal(await store.rewearItems(['r1', 'r2', 'r3']), 0);
  assert.deepEqual(['r1', 'r2', 'r3'].map((id) => docs[`items/${id}`].wears), [3, 0, 1]);
});

test('a backup waits for the wardrobe, and keeps settings made here', async () => {
  const { loadBackup, saveBackup } = await import('../app/backup.js');
  const file = new Blob([JSON.stringify({
    app: 'wardrobe', version: 1, settings: { city: 'Rome', styleNotes: 'plain', styles: ['smart'] }, items: [{ id: 'b1', type: 'hat' }], lookbook: [], photos: {},
  })]);
  await assert.rejects(loadBackup(file, () => {}), /still loading/);
  await assert.rejects(saveBackup(() => {}), /still loading/);
  docs['settings/main'] = { city: 'Oslo', styleNotes: '' };
  store.state.ready = true;
  assert.deepEqual(await loadBackup(file, () => {}), { added: 1, failed: 0, missing: [], error: undefined });
  store.state.ready = false;
  const { city, styleNotes, styles } = docs['settings/main'];
  assert.deepEqual([city, styleNotes, styles], ['Oslo', 'plain', ['smart']]);
  assert.equal(docs['items/b1'].type, 'hat');
  assert.equal(store.state.adding, false);
});

test('a backup brings photos back as they were', async () => {
  const { loadBackup, saveBackup } = await import('../app/backup.js');
  const bytes = [255, 216, 0, 1, 254];
  const uploaded = [];
  let file;
  const { upload } = apis.assets;
  const { fetch } = globalThis;
  apis.assets.upload = async (blob) => { uploaded.push([...new Uint8Array(await blob.arrayBuffer())]); return { id: 'back' }; };
  apis.downloads = { save: async ({ data }) => { file = data; } };
  globalThis.fetch = async (url) => (url === '/_blob/gone' ? new Response('', { status: 404 }) : new Response(new Uint8Array(bytes)));
  globalThis.FileReader = class {
    async readAsDataURL(blob) {
      this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
      this.onload();
    }
  };
  Object.assign(store.state, {
    ready: true, items: [{ id: 'p1', type: 'jeans', wears: 2, photo: 'gone' }, { id: 'p2', type: 'jeans', wears: 3, photo: 'a' }], lookbook: [{ id: 'p3', photo: 'b' }],
  });
  assert.equal(await saveBackup(() => {}), 1);
  Object.assign(store.state, { items: [], lookbook: [] });
  const { upload: works } = apis.assets;
  const full = Object.assign(new Error('full'), { code: 'quota_or_state' });
  apis.assets.upload = async () => { throw full; };
  assert.deepEqual(await loadBackup(file, () => {}), { added: 1, failed: 2, missing: ['jeans'], error: full }, 'says why it failed');
  apis.assets.upload = works;
  assert.deepEqual(await loadBackup(file, () => {}), { added: 3, failed: 0, missing: ['jeans'], error: undefined });
  store.state.ready = false;
  assert.deepEqual([docs['items/p1'].photo, docs['items/p2'].photo, docs['lookbook/p3'].photo], [null, 'back', 'back']);
  assert.equal(docs['items/p2'].wears, 3);
  assert.deepEqual(uploaded, [bytes, bytes]);
  apis.assets.upload = upload;
  globalThis.fetch = fetch;
});

test('loading a backup shows why it failed and which photos are missing', async () => {
  const { made, element } = fakePage();
  const { document } = globalThis;
  const { upload } = apis.assets;
  globalThis.document = { createElement: element, createElementNS: element, getElementById: element };
  const { setupSettings } = await import('../app/views/settings.js');
  setupSettings();
  const input = made.find((el) => el.id === 'load-backup');
  const status = made.find((el) => el.role === 'status');
  const jeans = (id, photo) => ({ id, type: 'jeans', colour: 'navy', photo });
  input.files = [new Blob([JSON.stringify({
    app: 'wardrobe', version: 1, items: [jeans('s1', 'here'), jeans('s2', 'lost')], lookbook: [{ id: 's3', photo: 'lost' }], photos: { here: 'data:image/jpeg;base64,AA==' },
  })])];
  apis.assets.upload = async () => { throw Object.assign(new Error('full'), { code: 'quota_or_state' }); };
  Object.assign(store.state, { ready: true, items: [], lookbook: [] });
  input.onchange();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.match(status.textContent, /^2 added, 1 failed\. Photo storage is full\..*Photos missing in this file: navy jeans, lookbook photo\.$/);
  input.files = [new Blob(['cut off'])];
  input.onchange();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.equal(status.textContent, 'This file is damaged or not a backup.');
  store.state.ready = false;
  apis.assets.upload = upload;
  globalThis.document = document;
});

test('a list says what was not done, and stops when the rest would fail too', async () => {
  const { each } = await import('../app/ui.js');
  const go = (bad) => each(['a', 'b', 'c'], () => {}, async (x) => { if (x === 'b') throw bad; return x === 'a' ? 'no tags' : null; });
  const once = await go(new Error('unreadable'));
  assert.deepEqual([once.failed.map((f) => [f.entry, f.place]), once.issues], [[['b', 2]], ['no tags']]);
  const stopped = await go({ stop: true });
  assert.deepEqual(stopped.failed.map((f) => [f.entry, f.place]), [['b', 2], ['c', 3]]);
});

test('bulk wash reports what failed', async () => {
  for (let i = 0; i < 7; i++) docs[`items/w${i}`] = { type: 'shirt', wears: 2 };
  const failed = await store.washItems(['w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'missing']);
  assert.equal(failed, 1);
  assert.equal(docs['items/w6'].wears, 0);
});

test('a new item is kept when tagging fails', async () => {
  answer = new Error('busy');
  assert.equal(await store.addItem(new Blob(['x'])), answer);
  assert.equal(docs['items/new'].type, null);
  assert.equal(docs['items/new'].photo, 'photo1');
  answer = { type: 'Shirt', colour: 'dark blue', needsIroning: true };
  assert.equal(await store.addItem(new Blob(['x'])), null);
  assert.equal(docs['items/new'].type, 'shirt');
  assert.equal(docs['items/new'].colour, 'navy');
  // A coat alone does not tell whether it is elegant.
  answer = { type: 'coat', colour: 'black', picture: 'puffer' };
  await store.addItem(new Blob(['x']));
  assert.equal(docs['items/new'].example, 'puffer');
});

test('a type picked while the tags are on their way stays', async () => {
  const { json } = apis.sample;
  apis.sample.json = async () => {
    await store.changeItem('new', (i) => ({ ...i, type: picked, colour: 'black' }));
    return { type: 'jacket', colour: 'grey' };
  };
  let picked = 'coat';
  await store.addItem(new Blob(['x']));
  assert.deepEqual([docs['items/new'].type, docs['items/new'].colour], ['coat', 'black']);
  picked = 'dress';
  await store.addItem(new Blob(['x']));
  assert.equal(docs['items/new'].type, 'jacket', 'a type the app does not have is replaced');
  apis.sample.json = json;
});

test('a second tap counts only soon after the first', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { document } = globalThis;
  const { element } = fakePage();
  globalThis.document = { createElement: element, getElementById: element };
  const { twoTap } = await import('../app/ui.js');
  let done = 0;
  const button = twoTap({ textContent: 'Remove' }, 'Tap again', async () => { done += 1; });
  await button.onclick();
  assert.equal(button.textContent, 'Tap again');
  t.mock.timers.tick(6000);
  assert.equal(button.textContent, 'Remove');
  await button.onclick();
  assert.equal(done, 0, 'counts as a first tap again');
  await button.onclick();
  assert.deepEqual([done, button.textContent], [1, 'Remove']);
  globalThis.document = document;
});

test('deleting an item deletes its photo', async () => {
  await store.removeItem({ id: 'new', photo: 'photo1' });
  assert.equal(docs['items/new'], undefined);
  assert.deepEqual(deleted, ['photo1']);
  docs['items/new'] = {};
  const { delete: remove } = apis.assets;
  apis.assets.delete = async () => { throw new Error('offline'); };
  await store.removeItem({ id: 'new', photo: 'photo1' });
  assert.equal(docs['items/new'], undefined);
  apis.assets.delete = remove;
});

test('a refused question is asked again after a wait, other errors are not', async () => {
  const { askJson } = await import('../app/platform.js');
  const refuse = (code) => Object.assign(new Error(code), { code });
  const results = [refuse('rate_limited'), { type: 'hat' }];
  const { json } = apis.sample;
  let asked = 0;
  apis.sample.json = async () => {
    const result = results[asked++];
    if (result instanceof Error) throw result;
    return result;
  };
  assert.deepEqual(await askJson('?', {}, [0]), { type: 'hat' });
  results.push(refuse('rate_limited'), refuse('not_granted'));
  await assert.rejects(askJson('?', {}), { code: 'rate_limited' });
  await assert.rejects(askJson('?', {}, [0, 0]), { code: 'not_granted' });
  assert.equal(asked, 4);
  apis.sample.json = json;
});

test('after the wait did not help, the next photos do not wait again', async () => {
  const { setTimeout: real } = globalThis;
  const waited = [];
  globalThis.setTimeout = (done, ms) => { waited.push(ms); done(); };
  answer = Object.assign(new Error('limit'), { code: 'rate_limited' });
  await store.addItem(new Blob(['x']));
  await store.addItem(new Blob(['x']));
  assert.deepEqual(waited, [15000, 30000, 30000]);
  answer = { type: 'hat' };
  await store.addItem(new Blob(['x']));
  answer = Object.assign(new Error('limit'), { code: 'rate_limited' });
  await store.addItem(new Blob(['x']));
  assert.equal(waited.length, 6);
  globalThis.setTimeout = real;
});

test('an item saved with a type the app no longer has asks for a new one', async () => {
  const snap = (docs) => ({ docs, metadata: { fromCache: false }, data: () => ({}) });
  const { db } = apis;
  apis.db = {
    collection: (path) => ({ onSnapshot: (heard) => heard(snap(path === 'items'
      ? [['a', 'dress'], ['b', 'shirt'], ['c', null]].map(([id, type]) => ({ id, data: () => ({ type }) })) : [])) }),
    doc: () => ({ onSnapshot: (heard) => heard(snap([])) }),
  };
  await store.start(() => {}, assert.fail);
  apis.db = db;
  assert.deepEqual(store.state.items.map((item) => item.type), [null, 'shirt', null]);
  assert.deepEqual(store.typedItems().map((item) => item.id), ['b']);
});

test('a save that fails is never reported as done', async () => {
  docs['items/f1'] = { type: 'jeans', wears: 1 };
  failing = 'before';
  await assert.rejects(store.changeItem('f1', (i) => ({ ...i, colour: 'blue' })), /not saved/);
  assert.equal(await store.washItems(['f1']), 1);
  failing = '';
});

test('own wear limits decide what is clean, and what wearing again leaves', async () => {
  const { settings } = store.state;
  docs['items/l1'] = { type: 'jeans', wears: 2 };
  store.state.items = [{ id: 'l1', ...docs['items/l1'] }, { id: 'l2', type: 'sweater', wears: 4 }];
  store.state.settings = { ...settings, limits: { jeans: 2, sweater: 6 } };
  assert.deepEqual([store.laundryItems(), store.cleanItems()].map((list) => list.map((i) => i.id)), [['l1'], ['l2']]);
  await store.rewearItems(['l1']);
  assert.equal(docs['items/l1'].wears, 1);
  Object.assign(store.state, { items: [], settings });
});

test('an own photo is shown instead of the example, which still says what kind it is, and a described piece is added once', async () => {
  deleted.length = 0;
  docs['items/o'] = { type: 'coat', example: 'puffer', wears: 2 };
  failing = 'before';
  await assert.rejects(store.addOwnPhoto('o', new Blob(['x'])), /not saved/);
  assert.deepEqual(deleted.splice(0), ['photo1']);
  failing = 'after';
  await store.addOwnPhoto('o', new Blob(['x']));
  failing = '';
  assert.deepEqual([docs['items/o'], deleted], [{ type: 'coat', example: 'puffer', wears: 2, photo: 'photo1' }, []]);
  docs['items/o'].photo = 'newer';
  await assert.rejects(store.addOwnPhoto('o', new Blob(['x'])), /already has a photo/);
  assert.deepEqual([docs['items/o'].photo, deleted], ['newer', ['photo1']]);
  await store.addDescribed({ id: 'd1', text: 'hat', owned: false, type: 'hat', colour: 'red' });
  assert.equal(docs['items/d1'].type, 'hat');
});

test('a cut-out is an extra picture, and turning it off keeps the photo', async () => {
  const { InferenceSession } = await import('../app/cutout/ort.wasm.min.mjs#1');
  const { fetch, document } = globalThis;
  const { create } = InferenceSession;
  let map = new Float32Array(320 * 320).fill(1, 0, 320 * 100);
  InferenceSession.create = async () => ({ inputNames: ['in'], outputNames: ['out'], run: async () => ({ out: { data: map } }) });
  globalThis.fetch = async () => new Response('x');
  const image = () => ({ data: new Uint8ClampedArray(320 * 320 * 4) });
  globalThis.document = { createElement: () => ({
    getContext: () => ({ drawImage() {}, putImageData() {}, getImageData: image, createImageData: image }), toBlob: (done) => done(new Blob(['x'])),
  }) };
  deleted.length = 0;
  const [first, second] = [{ type: 'jeans', photo: 'own' }, { type: 'jeans', photo: 'own2' }];
  Object.assign(docs, { 'items/c1': first, 'items/c2': second });
  assert.equal(await store.cutItem({ id: 'c1', photo: 'own' }), true);
  assert.deepEqual(docs['items/c1'], { ...first, cut: 'photo1' });
  await store.uncutItem({ id: 'c1', photo: 'own', cut: 'photo1' });
  assert.deepEqual([docs['items/c1'], deleted.splice(0)], [{ ...first, cut: false }, ['photo1']]);
  failing = 'before';
  await assert.rejects(store.cutItem({ id: 'c1', photo: 'own' }), /not saved/);
  failing = '';
  map = new Float32Array(320 * 320);
  assert.equal(await store.cutItem({ id: 'c2', photo: 'own2' }), false);
  assert.equal(docs['items/c2'].cut, false, 'not tried again');
  deleted.length = 0;
  docs['lookbook/k'] = {};
  await store.removeItem({ id: 'c1', photo: 'own', cut: 'cut1' });
  await store.removeLook({ id: 'k', photo: 'look1' });
  assert.deepEqual([docs['items/c1'], docs['lookbook/k'], deleted.splice(0)], [undefined, undefined, ['own', 'cut1', 'look1']]);
  InferenceSession.create = create;
  Object.assign(globalThis, { fetch, document });
});

test('loading an old backup never touches what is already here', async () => {
  const { loadBackup } = await import('../app/backup.js');
  docs['items/b1'] = { type: 'hat', wears: 5 };
  Object.assign(store.state, { ready: true, items: [{ id: 'b1', ...docs['items/b1'] }] });
  const file = new Blob([JSON.stringify({ app: 'wardrobe', version: 1, items: [{ id: 'b1', type: 'hat', wears: 1 }] })]);
  assert.equal((await loadBackup(file, () => {})).added, 0);
  assert.equal(docs['items/b1'].wears, 5);
  Object.assign(store.state, { ready: false, items: [] });
});

test('the wardrobe counts as loaded only after the server answered for every part', async () => {
  const { db } = apis;
  const heard = {};
  const listen = (path) => ({ onSnapshot: (on) => { heard[path] = on; } });
  apis.db = { collection: listen, doc: listen };
  await store.start(() => {}, assert.fail);
  apis.db = db;
  const send = (path, rows, fromCache = false) => {
    heard[path]({ docs: rows.map((row) => ({ id: row.id, data: () => row })), data: () => undefined, metadata: { fromCache } });
    return store.state.ready;
  };
  const answers = [send('items', []), send('lookbook', []), send('diary', []), send('settings/main', []), send('daily', [], true), send('daily', [{ id: 'today', occasion: 'office' }])];
  assert.deepEqual(answers, [false, false, false, false, false, true]);
  assert.equal(store.state.daily.today.occasion, 'office');
  assert.ok(store.state.settings.occasions.office, 'a new user starts from the defaults');
  store.state.ready = false;
});

test('a deleted item never comes back through a change that was still being saved', async () => {
  docs['items/d2'] = { type: 'jeans', photo: 'own' };
  await Promise.all([store.changeItem('d2', (i) => ({ ...i, colour: 'blue' })), store.removeItem({ id: 'd2', photo: 'own' })]);
  assert.equal(docs['items/d2'], undefined);
});

test('tags leave alone what was filled in by hand', async () => {
  docs['items/t1'] = { type: null, colour: 'olive', warmth: 'medium', photo: 'own' };
  const { fetch } = globalThis;
  globalThis.fetch = async () => new Response('x');
  answer = { name: 'Green polo', type: 'polo', colour: 'green', warmth: 'light' };
  await store.tagItem({ id: 't1', photo: 'own' });
  globalThis.fetch = fetch;
  const { name, type, colour, warmth } = docs['items/t1'];
  assert.deepEqual([name, type, colour, warmth], [null, 'polo', 'olive', 'light']);
});

test('the last occasion, style or budget cannot be removed', async () => {
  await assert.rejects(store.changeSetting('styles', () => []), /at least one/);
});

test('a photo that was missing comes back from a complete backup, without touching the rest', async () => {
  const { loadBackup } = await import('../app/backup.js');
  docs['items/b2'] = { type: 'hat', wears: 5, photo: null };
  Object.assign(store.state, { ready: true, items: [{ id: 'b2', ...docs['items/b2'] }] });
  const file = (photos) => new Blob([JSON.stringify({ app: 'wardrobe', version: 1, items: [{ id: 'b2', type: 'hat', wears: 1, photo: 'p' }], photos })]);
  await loadBackup(file({}), () => {});
  assert.equal(docs['items/b2'].photo, null);
  await loadBackup(file({ p: 'data:image/jpeg;base64,AA==' }), () => {});
  assert.deepEqual([docs['items/b2'].photo, docs['items/b2'].wears], ['photo1', 5]);
  Object.assign(store.state, { ready: false, items: [] });
});

test('a backup adds the diary outfits that are missing on a day, and leaves the others', async () => {
  const { loadBackup } = await import('../app/backup.js');
  const outfits = { a: { ids: ['x'], title: 'old' }, b: { ids: ['y'], title: 'old' } };
  const file = new Blob([JSON.stringify({ app: 'wardrobe', version: 1, items: [], diary: [{ id: '2026-12-20', outfits }, { id: '2026-12-21', outfits }] })]);
  docs['diary/2026-12-20'] = { outfits: { a: { ids: ['z'], title: 'new' } } };
  docs['diary/2026-12-21'] = { outfits: {} };
  Object.assign(store.state, { ready: true, diary: ['2026-12-20', '2026-12-21'].map((id) => ({ id, ...docs[`diary/${id}`] })) });
  assert.equal((await loadBackup(file, () => {})).added, 2);
  assert.deepEqual(['2026-12-20', '2026-12-21'].map((id) => Object.values(docs[`diary/${id}`].outfits).map(({ title }) => title).sort()), [['new', 'old'], ['old', 'old']]);
  store.state.diary = ['2026-12-20', '2026-12-21'].map((id) => ({ id, ...docs[`diary/${id}`] }));
  assert.equal((await loadBackup(file, () => {})).added, 0);
  Object.assign(store.state, { ready: false, diary: [] });
});
