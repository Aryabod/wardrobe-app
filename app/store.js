import * as platform from './platform.js';
import { cutOut } from './cutout.js';
import { cleanTags } from './core/tags.js';
import { pickedExample } from './core/examples.js';
import { localDate } from './core/dates.js';
import { inLaundry, iron, rewear, soil, wear, wash, wearLimit } from './core/laundry.js';
import { DEFAULT_SETTINGS, TYPES } from './core/vocabulary.js';
import { TAG_PROMPT } from './prompts.js';

const SETTINGS = 'settings/main';
const itemPath = (id) => `items/${id}`;

// daily holds the outfits of today and tomorrow, and results that can be made again: weather, the reminder and shopping ideas.
// diary holds what was worn, one row for each day.
export const state = { items: [], lookbook: [], diary: [], daily: {}, settings: DEFAULT_SETTINGS, ready: false, adding: false };

let changed = () => {};

// While many items come in, no outfit is picked yet.
export function setAdding(adding) {
  state.adding = adding;
  changed();
}

export async function start(onChange, onError) {
  changed = onChange;
  const waiting = new Set(['items', 'lookbook', 'diary', 'daily', 'settings']);
  const heard = (name, snap) => {
    if (!snap.metadata.fromCache) waiting.delete(name);
    state.ready = !waiting.size;
    onChange();
  };
  const rows = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  for (const name of ['items', 'lookbook', 'diary']) {
    (await platform.collection(name)).onSnapshot((snap) => {
      state[name] = rows(snap);
      // Items saved with a type the app no longer has ask for a new one.
      if (name === 'items') state.items = state.items.map((item) => (Object.hasOwn(TYPES, item.type ?? '') ? item : { ...item, type: null }));
      heard(name, snap);
    }, onError);
  }
  (await platform.collection('daily')).onSnapshot((snap) => {
    state.daily = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    heard('daily', snap);
  }, onError);
  (await platform.doc(SETTINGS)).onSnapshot((snap) => {
    state.settings = { ...DEFAULT_SETTINGS, ...snap.data() };
    heard('settings', snap);
  }, onError);
}

const queues = new Map();

// Reads what is really stored. A copy kept on this device can be older than what another device saved.
async function read(ref) {
  let snap = await ref.get();
  if (snap.metadata.fromCache) {
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
    snap = await ref.get();
  }
  if (snap.metadata.fromCache) throw Object.assign(new Error('Storage could not be reached'), { code: 'unavailable' });
  return snap;
}

// One at a time per document, so a slow change can never bring back what was deleted after it.
function queued(path, action) {
  const next = (queues.get(path) ?? Promise.resolve()).catch(() => {}).then(action);
  queues.set(path, next);
  return next;
}

// Reads the stored copy, edits it and writes it back.
function change(path, edit, { create = false } = {}) {
  return queued(path, async () => {
    const ref = await platform.doc(path);
    const snap = await read(ref);
    if (!snap.exists && !create) throw new Error('This item was deleted');
    const data = edit(snap.data() ?? {});
    await ref.set(data);
    return data;
  });
}

export const changeItem = (id, edit) => change(itemPath(id), edit);
export const changeSetting = (key, edit) => change(SETTINGS, (stored) => {
  const value = edit(stored[key] ?? DEFAULT_SETTINGS[key]);
  // Another device can have removed the others in the meantime.
  if (['occasions', 'styles', 'budgets'].includes(key) && !Object.keys(value).length) throw new Error('Keep at least one.');
  return { ...stored, [key]: value };
}, { create: true });

export async function changeDaily(name, edit) {
  const data = await change(`daily/${name}`, edit, { create: true });
  // The next step may need this before the subscription delivers it.
  state.daily = { ...state.daily, [name]: data };
}

// date: the day the outfits were worn.
export const changeDiary = (date, edit) => change(`diary/${date}`, (day) => ({ outfits: edit(day.outfits ?? {}) }), { create: true });
// From a backup. What is here already stays.
export const addDay = ({ id, data }) => changeDiary(id, (here) => ({ ...data.outfits, ...here }));

export const wearItem = (id, date = localDate()) => changeItem(id, (item) => wear(item, date, localDate()));

// Works through a list a few at a time and returns how many failed.
export async function inBatches(list, action, size = 5) {
  let failed = 0;
  for (let i = 0; i < list.length; i += size) {
    const results = await Promise.allSettled(list.slice(i, i + size).map(action));
    failed += results.filter((r) => r.status === 'rejected').length;
  }
  return failed;
}

export const rewearItems = (ids) => inBatches(ids, (id) => changeItem(id, (item) => rewear(item, state.settings.limits)));
export const washItems = (ids) => inBatches(ids, (id) => changeItem(id, (item) => wash(item, localDate())));

export const ironItems = (ids) => inBatches(ids, (id) => changeItem(id, iron));
export const soilItems = (ids) => inBatches(ids, (id) => changeItem(id, (item) => soil(item, state.settings.limits)));

// Adding many photos at once passes the limit of about 30 questions a minute.
const TAG_WAITS = [15, 30, 30];
// Once waiting did not help, the plan's own limit is reached and more waiting is pointless.
let waits = TAG_WAITS;

async function tag(id, blob) {
  let answer;
  try {
    answer = await platform.askJson(TAG_PROMPT, { images: blob, modelTier: 'default', cache: false }, waits);
    waits = TAG_WAITS;
  } catch (e) {
    if (e?.code === 'rate_limited') waits = [];
    throw e;
  }
  const tags = cleanTags(answer);
  tags.example = pickedExample({ type: tags.type, example: answer.picture });
  if (!tags.type) throw new Error('The type was not recognised');
  // Only a jersey is asked for its name. Any other name would be made up.
  if (!['t-shirt', 'top'].includes(tags.type)) tags.name = null;
  // What was filled in by hand in the meantime stays. With a type picked, that is everything.
  const blank = cleanTags(null);
  const open = (item, key) => key === 'type' || (String(item[key] ?? blank[key]) === String(blank[key])
    // The second colour can be the one that was already picked as the first.
    && !(key === 'colour2' && tags.colour2 === item.colour));
  await changeItem(id, (item) => (Object.hasOwn(TYPES, item.type ?? '') ? item
    : { ...item, ...Object.fromEntries(Object.entries(tags).filter(([key]) => open(item, key))) }));
}

export async function tagItem(item) {
  await tag(item.id, await platform.readPhoto(item.photo));
}

// Saves the item before tagging it, so a failed tagging never loses the photo.
// Resolves to the tagging error, if there was one.
export async function addItem(file) {
  const blob = await platform.compressPhoto(file);
  const id = await savePhotoRow('items', null, blob, { ...cleanTags(null), addedAt: new Date().toISOString() });
  return tag(id, blob).then(() => null, (e) => e);
}

// A piece without a photo of its own. The id comes with it, so trying again never adds it twice.
export const addDescribed = ({ id, text, owned, ...item }) => savePhotoRow('items', id, null, { ...item, addedAt: new Date().toISOString() });

// Gives an item its own photo instead of the example. Everything else about it stays.
export async function addOwnPhoto(id, file) {
  const photo = await platform.uploadPhoto(await platform.compressPhoto(file));
  try {
    await changeItem(id, (item) => {
      // From another device, or while a backup was loading. The one that is there stays.
      if (item.photo && item.photo !== photo) throw new Error('This piece already has a photo.');
      return { ...item, photo };
    });
  } catch (e) {
    if (!await dropUnused(itemPath(id), 'photo', photo)) throw e;
  }
  return { id, photo };
}

// After a failed save. The save can still have worked, so the photo goes only when the stored row does not use it.
// Resolves to whether it was saved after all.
async function dropUnused(path, key, photo) {
  try {
    const snap = await read(await platform.doc(path));
    if (snap.data()?.[key] === photo) return true;
    await platform.deletePhoto(photo);
  } catch {
    // Not known, so the photo stays.
  }
  return false;
}

// Saves the piece without its background. cut is that picture, or false to show the photo itself.
export async function cutItem({ id, photo }) {
  const picture = await cutOut(await platform.readPhoto(photo));
  const cut = picture ? await platform.uploadPhoto(picture) : false;
  let old;
  try {
    await changeItem(id, (item) => { old = item.cut; return { ...item, cut }; });
  } catch (e) {
    if (!cut || !await dropUnused(itemPath(id), 'cut', cut)) throw e;
  }
  if (old) await discard(old);
  return Boolean(cut);
}

// The item itself is saved by then, so a photo that stays behind is not worth an error.
const discard = (photo) => platform.deletePhoto(photo).catch(() => {});

export async function uncutItem({ id, cut }) {
  await changeItem(id, (item) => ({ ...item, cut: false }));
  if (cut) await discard(cut);
}

export async function addLook(file) {
  await savePhotoRow('lookbook', null, await platform.compressPhoto(file), { addedAt: new Date().toISOString() });
}

// Uploads a photo and saves the document that points to it, or neither.
export async function savePhotoRow(collection, id, blob, data) {
  const photo = blob && await platform.uploadPhoto(blob);
  const rows = await platform.collection(collection);
  const ref = id ? rows.doc(id) : rows.doc();
  try {
    await ref.set({ ...data, photo });
  } catch (e) {
    if (!photo || !await dropUnused(`${collection}/${ref.id}`, 'photo', photo)) throw e;
  }
  return ref.id;
}

async function removeRow(path, ...photos) {
  await queued(path, async () => (await platform.doc(path)).delete());
  await Promise.all(photos.filter(Boolean).map(discard));
}
export const removeItem = ({ id, photo, cut }) => removeRow(itemPath(id), photo, cut);
export const removeLook = ({ id, photo }) => removeRow(`lookbook/${id}`, photo);

// Takes settings from a backup, but keeps what was already set here.
export const fillSettings = (settings) => change(SETTINGS, (stored) => ({
  ...settings, ...Object.fromEntries(Object.entries(stored).filter(([, value]) => value !== '')),
}), { create: true });

// Items without a type cannot be used by the core logic yet.
export const typedItems = () => state.items.filter((item) => item.type);
// Without what is lent out, stored or somewhere else.
export const hereItems = () => typedItems().filter((item) => !item.away);
export const laundryItems = () => hereItems().filter((item) => inLaundry(item, state.settings.limits));
// Everything worn since its last wash, also what has not reached its limit.
export const wornItems = () => hereItems().filter((item) => item.wears > 0 && wearLimit(item, state.settings.limits) !== null);
export const cleanItems = () => hereItems().filter((item) => !inLaundry(item, state.settings.limits));
