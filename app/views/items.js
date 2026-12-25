import { $, h, segments, titleOf, twoTap, picture, updatePicture, renderList, run, each, problem, say } from '../ui.js';
import { icon } from '../icons.js';
import { state, addItem, addLook, cutItem, removeLook, tagItem, changeSetting, setAdding } from '../store.js';
import { describeLookbook } from '../stylist.js';
import { bar, fill } from '../sheets.js';
import { exampleOf } from '../core/examples.js';
import { TYPES } from '../core/vocabulary.js';
import { inLaundry, wearLimit } from '../core/laundry.js';
import { openEditor } from './editor.js';
import { describeClothes } from './describe.js';
import { diaryView, renderDiary } from './diary.js';
import { copyCard } from './looks.js';

const GROUPS = {
  'Needs a type': [undefined],
  Tops: ['base'],
  Layers: ['layered', 'hoodie', 'mid'],
  'Jackets and coats': ['outer'],
  Bottoms: ['bottom'],
  Suits: ['suit'],
  Shoes: ['footwear'],
  'Socks and accessories': ['socks', 'accessory'],
};

// Every type, in the same groups, for menus.
export const TYPE_GROUPS = Object.entries(GROUPS).filter(([, [slot]]) => slot).map(([title, slots]) => ({
  title, values: Object.keys(TYPES).filter((type) => slots.includes(TYPES[type].slot)),
}));

export function wearText(item) {
  if (!item.type) return 'Choose a type';
  if (item.away) return 'Not here';
  const limit = wearLimit(item, state.settings.limits);
  if (limit === null) return 'No washing';
  if (inLaundry(item, state.settings.limits)) return 'In laundry';
  return `${item.wears ?? 0} of ${limit} wears`;
}

export const tileContent = (item) => [picture(item), h('b'), h('small')];

export function updateTile(el, item) {
  updatePicture(el, item);
  el.querySelector('b').textContent = titleOf(item);
  el.querySelector('small').textContent = wearText(item);
  el.toggleAttribute('data-example', Boolean(exampleOf(item)));
}

export function updateItemTile(el, item) {
  updateTile(el, item);
  el.toggleAttribute('data-dirty', Boolean(item.type) && (item.away === true || inLaundry(item, state.settings.limits)));
}

const createTile = (item) => h('button', { className: 'tile', onclick: () => openEditor(item.id) },
  ...tileContent(item));

export function itemTile(item) {
  const el = createTile(item);
  el.dataset.id = item.id;
  updateItemTile(el, item);
  return el;
}

const createLook = (look) => h('div', { className: 'tile' }, picture(look), twoTap(
  { className: 'text danger', textContent: 'Remove' },
  'Tap again',
  async () => {
    const last = state.lookbook.length === 1;
    await removeLook(look);
    if (last) await changeSetting('styleNotes', () => '');
  },
));

export const PHOTO_TIP = 'For clean cut\u2011outs, lay it flat on a plain background.';

const newestFirst = (rows) => [...rows].sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''));
const untagged = () => state.items.filter((item) => !item.type);
// Not tried yet. After a try, cut is a picture or false.
const uncut = () => state.items.filter((item) => item.photo && item.cut === undefined);

const AWAY = 'Not here';
let part = 'clothes';
let filter = null;
let busy = false;

export const empty = (id, name, title, text) => h('div', { id, className: 'empty' }, icon(name), h('h2', { textContent: title }), h('p', { textContent: text }));

export function renderItems() {
  for (const id of ['clothes', 'lookbook', 'diary']) $(id).hidden = id !== part;
  if (part === 'diary') renderDiary();

  const groups = Object.entries(GROUPS)
    .map(([id, slots]) => ({ id, items: newestFirst(state.items).filter((item) => slots.includes(TYPES[item.type]?.slot)) }))
    .filter((group) => group.items.length);
  const away = state.items.filter((item) => item.away).length;
  if (filter === AWAY ? !away : !groups.some((group) => group.id === filter)) filter = null;
  $('filters').hidden = groups.length < 2 && !away;
  renderList($('filters'), [{ id: 'All' }, ...groups, ...(away ? [{ id: AWAY, count: away }] : [])], ({ id }) => h('button', {
    textContent: id, onclick: () => { filter = id === 'All' ? null : id; renderItems(); },
  }), (el, { id, count }) => {
    if (count) el.textContent = `${id}: ${count}`;
    el.ariaPressed = String(id === (filter ?? 'All'));
  });
  renderList(
    $('item-groups'),
    filter === AWAY ? groups.map((group) => ({ ...group, items: group.items.filter((item) => item.away) })).filter((group) => group.items.length)
      : groups.filter((group) => !filter || group.id === filter),
    ({ id }) => h('div', { className: 'shelf' }, h('h2', { textContent: id }), h('div', { className: 'grid' })),
    (el, group) => renderList(el.lastChild, group.items, createTile, updateItemTile),
  );
  $('no-items').hidden = !state.ready || busy || groups.length > 0;
  const count = untagged().length;
  $('tag-untagged').hidden = busy || !count;
  $('tag-untagged').textContent = `Tag ${count} without a type`;
  $('cut-uncut').hidden = busy || !uncut().length;
  $('cut-uncut').textContent = `Cut out ${uncut().length} ${uncut().length === 1 ? 'photo' : 'photos'}`;

  $('no-looks').hidden = !state.ready || busy || state.lookbook.length > 0;
  $('style-card').hidden = !state.lookbook.length;
  $('style-notes').textContent = state.settings.styleNotes || 'Not described yet.';
  renderList($('looks'), newestFirst(state.lookbook), createLook, () => {});
}

let running = Promise.resolve();
// One list at a time, since they share the line that shows how far it is.
function work(...args) {
  const next = running.then(() => goThrough(...args));
  running = next.catch(() => {});
  return next;
}

async function goThrough(list, verb, action, tip = '') {
  busy = true;
  renderItems();
  const result = await each(list, (i, n) => { $('progress').textContent = `${verb} ${i} of ${n}. Keep this page open. ${tip}`; }, action);
  busy = false;
  $('progress').textContent = '';
  renderItems();
  return result;
}

// For photos that are already here: what failed can be started again with the same button.
async function redo(list, verb, action) {
  const { failed } = await work(list, verb, action);
  if (failed.length) say(`${failed.length} of ${list.length} had a problem. ${problem(failed[0].error)}`);
}

const cutAll = (list) => redo(list, 'Cutting out', async (item) => {
  // It can be cut out, turned off or deleted by now.
  if (uncut().some(({ id }) => id === item.id)) await cutItem(item);
});

// Stays until it is closed, since the photos in it are not saved anywhere.
function showReport({ failed, issues }, total, again) {
  const names = failed.map(({ entry, place }) => `photo ${place}${entry.name ? ` (${entry.name})` : ''}`).join(', ');
  if (!failed.length && !issues.length) return;
  const close = () => card.remove();
  const retry = h('button', { className: 'text', textContent: 'Try again', onclick: () => { close(); again(failed.map(({ entry }) => entry)); } });
  const card = h('div', { className: 'card' },
    failed.length > 0 && h('p', { textContent: `Not added, ${failed.length} of ${total}: ${names}. ${problem(failed[0].error)}` }),
    issues.length > 0 && h('p', { textContent: `Added without tags: ${issues.length}. ${problem(issues[0])}` }),
    h('div', { className: 'actions' }, failed.length > 0 && retry, h('button', { className: 'text', textContent: 'Close', onclick: close })));
  $('report').append(card);
}

async function addClothes(files) {
  const here = new Set(state.items.map((item) => item.id));
  setAdding(true);
  try {
    showReport(await work(files, 'Adding', addItem, PHOTO_TIP), files.length, (left) => addPhotos(left, addClothes));
  } finally {
    setAdding(false);
  }
  // Afterwards, so a slow download of the cut-out tool never holds up saving these photos.
  const fresh = uncut().filter((item) => !here.has(item.id));
  if (fresh.length) await cutAll(fresh);
}

async function addLooks(files) {
  const result = await work(files, 'Adding', addLook);
  showReport(result, files.length, (left) => addPhotos(left, addLooks));
  if (result.failed.length === files.length) return;
  $('progress').textContent = 'Looking at your style…';
  try {
    await describeLookbook();
  } finally {
    $('progress').textContent = '';
  }
}

const addPhotos = (files, add) => run($('add'), () => add(files));

// Asks how to add clothes.
export function pickClothes() {
  $('items').querySelector('[value=clothes]').click();
  const sheet = $('picker');
  const way = (title, text, action) => h('button', { className: 'row', onclick: () => { sheet.close(); action(); } },
    h('span', {}, h('b', { textContent: title }), h('small', { textContent: text })));
  fill(sheet, bar('picker-title', 'Add clothes', sheet), h('div', { className: 'group' },
    // Works only right after a tap.
    way('Choose photos', 'One item in each photo', () => $('add-photos').click()),
    way('Describe clothes', 'Type a piece or paste a list, without photos', describeClothes)));
}

export function setupItems() {
  const describe = h('button', { className: 'text', textContent: 'Describe again', onclick: () => run(describe, describeLookbook) });
  const tag = h('button', {
    id: 'tag-untagged', className: 'primary', onclick: () => run(tag, () => redo(untagged(), 'Tagging', tagItem)),
  });
  const cut = h('button', {
    id: 'cut-uncut', onclick: () => run(cut, () => cutAll(uncut())),
  });
  $('items').append(
    segments('items-part', 'Show', ['clothes', 'lookbook', 'diary'], (value) => { part = value; renderItems(); }),
    h('p', { id: 'progress', className: 'card', role: 'status' }),
    h('div', { id: 'report', role: 'alert' }),
    h('div', { id: 'clothes' },
      h('div', { id: 'filters', className: 'pills' }),
      tag,
      cut,
      h('div', { id: 'item-groups' }),
      empty('no-items', 'items', 'Your wardrobe is empty', `Tap + and pick photos, one item in each, or describe your clothes. ${PHOTO_TIP}`)),
    diaryView(),
    h('div', { id: 'lookbook' },
      copyCard(),
      h('div', { id: 'style-card', className: 'card' },
        h('div', { className: 'head' }, h('h2', { textContent: 'Your style' }), describe),
        h('p', { id: 'style-notes' })),
      h('div', { id: 'looks', className: 'grid' }),
      empty('no-looks', 'today', 'Show how you dress', 'Tap + and add a few photos of outfits you like wearing. Suggestions will follow your style.')),
  );
  $('add').append(icon('plus'));
  $('add').onclick = () => (part === 'lookbook' ? $('add-photos').click() : pickClothes());
  $('add-photos').onchange = ({ target }) => {
    const files = [...target.files];
    if (!files.length) return;
    target.value = '';
    addPhotos(files, part === 'lookbook' ? addLooks : addClothes);
  };
}
