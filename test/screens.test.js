import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { body, openPage } from './page.js';
import { item } from './helpers.js';
import { localDate } from '../app/core/dates.js';

const clothes = [
  item('t-shirt', { name: 'Club home jersey', colour2: 'red', pattern: 'stripes', link: 'https://example.com/jersey', wears: 1 }),
  item('shirt', { needsIroning: true, washedOn: localDate() }), item('sweater', { warmth: 'light' }), item('jeans'), item('trousers', { photo: 'p1', cut: 'c1' }),
  item('sneakers'), item('coat', { example: 'puffer' }), item('belt'), item('hat', { type: null, photo: 'p2' }),
];
const stored = {
  items: Object.fromEntries(clothes.map(({ id, ...data }) => [id, data])),
  lookbook: { l1: { photo: 'p3', addedAt: '2026-01-01' } },
  diary: {},
  daily: { weather: { date: localDate(), city: 'Oslo', minC: 13, maxC: 16, rainChance: 20, summary: 'Cloudy', sky: 'cloudy' } },
  settings: { main: { city: 'Oslo' } },
};
const listeners = {};
const snapDoc = (name, id) => ({ id, exists: id in stored[name], data: () => stored[name][id], metadata: { fromCache: false } });
const tell = (name) => listeners[name]?.(name === 'settings' ? snapDoc(name, 'main')
  : { docs: Object.keys(stored[name]).map((id) => snapDoc(name, id)), metadata: { fromCache: false } });
const ref = (path) => {
  const [name, id] = path.split('/');
  return {
    id,
    get: async () => snapDoc(name, id),
    set: async (data) => { stored[name][id] = structuredClone(data); tell(name); },
    onSnapshot: (listener) => { listeners[name] = listener; tell(name); },
  };
};
let answer = {};
const apis = {
  db: { doc: ref, collection: (name) => ({ onSnapshot: (listener) => { listeners[name] = listener; tell(name); }, doc: (id = `new${Math.random()}`) => ref(`${name}/${id}`) }) },
  assets: { upload: async () => ({ id: 'p9' }), delete: async () => {} },
  sample: { limits: async () => ({ webSearch: true }), json: async () => answer },
};
globalThis.claude = { use: async (name) => apis[name] ?? null };
openPage(await readFile(new URL('../app/index.html', import.meta.url), 'utf8'));

const settle = () => new Promise((resolve) => { setTimeout(resolve, 30); });
const find = (id) => body.all.find((el) => el.id === id);
const button = (text, from = body) => from.all.find((el) => el.tag === 'button' && el.textContent.includes(text));
const noMessage = () => assert.equal(find('message').hidden, true, find('message').textContent);

await import('../app/main.js');
await settle();

test('every tab opens and shows the clothes', async () => {
  for (const [tab, text] of [['today', 'Not this'], ['items', 'Club home jersey'], ['care', 'Club home jersey'], ['shop', 'Should I buy this?']]) {
    body.querySelector(`nav [data-tab=${tab}]`).click();
    await settle();
    assert.match(find(tab).textContent, new RegExp(text), tab);
  }
  noMessage();
});

test('"Not this" and swapping a piece change the outfit', async () => {
  body.querySelector('nav [data-tab=today]').click();
  const shown = () => find('today').querySelectorAll('.piece').map((el) => el.ariaLabel).join();
  const before = shown();
  assert.ok(before);
  await button('Not this').click();
  await settle();
  const after = shown();
  assert.notEqual(after, before);
  const { swap, optionFor, todayPlan } = await import('../app/stylist.js');
  const [one] = clothes.filter(({ id, type }) => type === 'jeans' || type === 'trousers').filter(({ id }) => optionFor(todayPlan()).ids.includes(id));
  const other = clothes.find(({ type }) => type === (one.type === 'jeans' ? 'trousers' : 'jeans'));
  await swap(optionFor(todayPlan()), one, other, { title: 'Your mix', why: '', tip: '' });
  await settle();
  assert.match(find('today').textContent, /Your mix/);
  assert.notEqual(shown(), after);
  noMessage();
});

test('a renamed style stays chosen', async () => {
  const { choose, todayPlan } = await import('../app/stylist.js');
  await choose({ style: 'sporty' });
  button('Sporty', find('settings')).click();
  find('form-name').value = 'Athletic';
  find('form').querySelector('form').onsubmit({ preventDefault() {} });
  await settle();
  assert.equal(todayPlan().style, 'athletic');
  noMessage();
});

test('photos that were not added stay listed until they are closed', async () => {
  const { upload } = apis.assets;
  const add = async (count) => {
    find('add-photos').files = Array.from({ length: count }, () => new Blob(['x']));
    find('add-photos').onchange({ target: find('add-photos') });
    await settle();
  };
  apis.assets.upload = async () => { throw new Error('No connection'); };
  await add(1);
  await add(2);
  assert.match(find('report').textContent, /Not added, 1 of 1.*Not added, 2 of 2/);
  apis.assets.upload = upload;
  answer = { type: 'polo', colour: 'white', warmth: 'light' };
  await add(1);
  assert.match(find('report').textContent, /Not added, 1 of 1.*Not added, 2 of 2/);
});

test('each piece opens, and its name can be changed', async () => {
  const { openEditor } = await import('../app/views/editor.js');
  for (const { id } of clothes) {
    openEditor(id);
    assert.equal(find('editor').open, true);
    find('editor').close();
  }
  openEditor(clothes[0].id);
  const name = find('edit-name');
  assert.equal(name.value, 'Club home jersey');
  name.value = 'Club away jersey';
  await name.onchange();
  assert.equal(stored.items[clothes[0].id].name, 'Club away jersey');
  assert.equal(stored.items[clothes[0].id].link, undefined, 'the page that was found is of the old one');
  // Its own photo arrives while the name is typed. Closing the sheet then must not open it again.
  document.activeElement = name;
  stored.items[clothes[0].id].photo = 'p1';
  tell('items');
  assert.equal(find('edit-name'), name);
  find('editor').close();
  assert.equal(find('editor').open, false);
  noMessage();
});

test('which kind of coat it is can be changed, and follows the type', async () => {
  const { openEditor } = await import('../app/views/editor.js');
  const coat = clothes.find(({ type }) => type === 'coat');
  openEditor(coat.id);
  assert.equal(find('edit-example').value, 'puffer');
  find('edit-example').click();
  button('Long coat', find('picker')).click();
  await settle();
  assert.equal(stored.items[coat.id].example, 'long-coat');
  stored.items[coat.id].type = 'jeans';
  tell('items');
  assert.equal(find('edit-example'), undefined, 'there is one kind of jeans');
  stored.items[coat.id].type = 'coat';
  tell('items');
  find('editor').close();
  noMessage();
});

test('a checked photo keeps its clothes when the page is drawn again, and ideas are shown', async () => {
  body.querySelector('nav [data-tab=shop]').click();
  answer = { type: 'sweater', colour: 'black', goesWith: [1, 2, 3, 4, 5] };
  const input = find('check-photo');
  input.files = [new Blob(['x'])];
  input.onchange();
  await settle();
  const tiles = () => find('check-more').querySelectorAll('.tile').length;
  const before = tiles();
  assert.ok(before);
  tell('items');
  assert.equal(tiles(), before);
  answer = { ideas: [{ piece: 'White T-shirt', price: 20, why: 'Goes with all.' }] };
  await find('find-ideas').click();
  await settle();
  assert.match(find('idea-list').textContent, /White T-shirt/);
  noMessage();
});

test('described clothes are checked first and then added', async () => {
  const { describeClothes } = await import('../app/views/describe.js');
  describeClothes();
  const send = async () => {
    find('form').querySelector('form').onsubmit({ preventDefault() {} });
    await settle();
  };
  const text = find('describe-text');
  text.value = 'club third jersey';
  text.oninput();
  answer = { items: [{ text: 'club third jersey', name: 'Club third jersey', type: 't-shirt', colour: 'green', colour2: 'white', pattern: 'hoops', count: 1 }] };
  await send();
  assert.match(find('form').textContent, /Club third jersey/);
  await send();
  const added = Object.values(stored.items).find(({ name }) => name === 'Club third jersey');
  assert.deepEqual([added?.colour, added?.colour2, added?.pattern], ['green', 'white', 'hoops']);
  assert.equal(find('form').open, false);
  noMessage();
});

// Ticks clothes in the sheet that is open and saves it.
async function tick(...ids) {
  for (const box of find('form').querySelectorAll('input.pick')) box.checked = ids.includes(box.value);
  find('form').querySelector('form').onsubmit({ preventDefault() {} });
  await settle();
}
const openTab = (tab) => body.querySelector(`nav [data-tab=${tab}]`).click();
const by = (type) => clothes.find((one) => one.type === type);
const formProblem = () => find('form').querySelector('.problem').textContent;

test('clothes that clash are marked after "Not this", and taken back in Settings', async () => {
  openTab('today');
  const plan = await import('../app/stylist.js');
  await plan.choose({ occasion: 'daily', style: 'casual', looks: {} });
  await settle();
  const turned = plan.optionFor(plan.todayPlan()).ids;
  await button('Not this').click();
  await settle();
  button('Did two pieces clash?').click();
  await tick(turned[0]);
  assert.match(formProblem(), /Tick 2 pieces/);
  await tick(turned[0], turned[1]);
  assert.equal(button('Did two pieces clash?'), undefined);
  assert.ok(Object.values(stored.items).some(({ never }) => never?.length));
  const remove = button('Remove', find('settings').querySelectorAll('li').find((el) => el.textContent.includes(' + ')));
  await remove.click();
  await remove.click();
  await settle();
  assert.ok(!Object.values(stored.items).some(({ never }) => never?.length));
  noMessage();
});

test('something else can be logged as worn, is in the diary, and can be worn again', async () => {
  openTab('today');
  const ids = [by('shirt').id, by('jeans').id];
  button('I’m wearing something else').click();
  await tick();
  assert.match(formProblem(), /at least one/);
  await tick(...ids);
  assert.match(find('today').textContent, /Wearing today/);
  openTab('items');
  find('items').querySelectorAll('input[name=items-part]').find(({ value }) => value === 'diary').onchange();
  assert.equal(find('days').querySelectorAll('.piece').length, 2);
  assert.match(find('days').textContent, /Not clean or not here: .*button-up/);
  assert.equal(button('Wear again', find('days')), undefined);
  openTab('today');
  await button('Undo').click();
  await settle();
  openTab('items');
  assert.equal(find('days').querySelectorAll('.piece').length, 0);
  stored.diary['2026-01-02'] = { outfits: { 'daily|casual': { ids, occasion: 'daily', style: 'casual', title: '' } } };
  tell('diary');
  openTab('items');
  await settle();
  await button('Wear again', find('days')).click();
  await settle();
  assert.match(find('today').textContent, /Worn before/);
  openTab('items');
  const forget = button('Remove', find('days'));
  await forget.click();
  await forget.click();
  await settle();
  assert.equal(find('no-diary').hidden, false);
  noMessage();
});

test('a piece can be built around, put in the laundry and marked as not here', async () => {
  const { openEditor } = await import('../app/views/editor.js');
  const jeans = by('jeans');
  openEditor(jeans.id);
  await find('edit-around').click();
  await settle();
  assert.equal(find('editor').open, false);
  assert.match(find('today').textContent, /Built around:.*jeans/i);
  await button('Remove', find('today')).click();
  await settle();
  assert.doesNotMatch(find('today').textContent, /Built around/);
  openEditor(jeans.id);
  await find('edit-dirty').click();
  await settle();
  assert.deepEqual([find('edit-dirty').hidden, find('edit-around').hidden], [true, true]);
  openTab('care');
  assert.match(find('laundry-list').textContent, /jeans/i);
  stored.items[jeans.id].wears = 0;
  tell('items');
  const away = find('edit-away');
  away.checked = true;
  await away.onchange({ target: away });
  await settle();
  find('editor').close();
  openTab('items');
  assert.match(find('filters').textContent, /Not here: 1/);
  button('Not here: 1', find('filters')).click();
  assert.equal(find('clothes').querySelectorAll('.tile').length, 1);
  stored.items[jeans.id].away = false;
  tell('items');
  assert.ok(find('clothes').querySelectorAll('.tile').length > 5, 'with nothing away, all clothes are shown again');
  noMessage();
});

test('ironed clothes leave the list', async () => {
  stored.items[by('shirt').id] = { ...stored.items[by('shirt').id], wears: 0, creased: true };
  tell('items');
  openTab('care');
  assert.equal(find('iron-list').children.length, 1);
  assert.equal(find('iron-selected').disabled, true);
  find('iron-all').click();
  assert.equal(find('iron-selected').textContent, 'Mark 1 ironed');
  await find('iron-selected').click();
  await settle();
  assert.deepEqual([find('iron-list').children.length, find('no-ironing').hidden], [0, false]);
  noMessage();
});

test('plans are typed in a sheet and shown until they are removed', async () => {
  openTab('today');
  body.querySelector('.plans').click();
  find('plans').value = '  dinner,  then <b>a walk ';
  await tick();
  assert.match(find('today').querySelector('.wish').textContent, /dinner, then b a walk/);
  await button('Remove', find('today')).click();
  await settle();
  assert.equal(find('today').querySelector('.wish'), null);
  noMessage();
});

test('a look is copied, and the mirror gives one change', async () => {
  const photo = async (id) => {
    find(id).files = [new Blob(['x'])];
    find(id).onchange();
    await settle();
  };
  openTab('items');
  answer = { items: [1, 4], possible: true, different: ['yours is black'], missing: ['a camel coat'] };
  await photo('copy-photo');
  assert.match(find('picker').textContent, /Your version.*yours is black.*a camel coat/s);
  answer = { items: [], possible: false, missing: ['a suit'] };
  await photo('copy-photo');
  assert.match(find('picker').textContent, /Not with these clothes.*a suit/s);
  find('picker').close();
  openTab('today');
  answer = { seen: true, good: 'x', change: 'Tuck in the shirt.' };
  await photo('mirror-photo');
  assert.match(find('picker').textContent, /One change.*Tuck in the shirt/s);
  await button('Add to lookbook', find('picker')).click();
  await settle();
  assert.equal(Object.keys(stored.lookbook).length, 2);
});

test('every question about yesterday can be answered', async () => {
  const { localDate: now, addDays } = await import('../app/core/dates.js');
  const yesterday = addDays(now(), -1);
  const ask = async (diary, lastWorn) => {
    stored.diary = diary;
    for (const one of Object.values(stored.items)) one.lastWorn = null;
    stored.items[by('sneakers').id].lastWorn = lastWorn;
    stored.daily.today = { ...stored.daily.today, asked: false, last: null };
    for (const name of ['diary', 'items', 'daily']) tell(name);
    openTab('today');
    await settle();
    return find('question');
  };
  const cold = { ids: [by('jeans').id], minC: 0, maxC: 4, occasion: 'daily', style: 'casual' };
  const felt = await ask({ [yesterday]: { outfits: { a: cold } } }, yesterday);
  assert.match(felt.textContent, /warm enough/);
  await button('Too cold', felt).click();
  await settle();
  assert.equal(stored.diary[yesterday].outfits.a.felt, 'cold');
  assert.equal(find('question'), undefined);

  await button('Choose', await ask({}, addDays(now(), -2))).click();
  await tick(by('jeans').id);
  assert.equal(stored.items[by('jeans').id].lastWorn, yesterday);
  assert.equal(find('question'), undefined);

  const away = await ask({}, addDays(now(), -20));
  assert.match(away.textContent, /a while/);
  await button('Choose', away).click();
  await tick(by('sweater').id);
  openTab('care');
  assert.match(find('laundry-list').textContent, /sweater/i);
  assert.equal(find('question'), undefined);

  await button('Skip', await ask({}, addDays(now(), -2))).click();
  await settle();
  assert.equal(find('question'), undefined);
  noMessage();
});
