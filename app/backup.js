import * as platform from './platform.js';
import { state, addDay, addOwnPhoto, savePhotoRow, fillSettings, inBatches, setAdding } from './store.js';
import { localDate } from './core/dates.js';
import { BACKUP_VERSION, readBackup } from './core/backup.js';
import { itemName } from './core/vocabulary.js';

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  // Every photo is stored as a JPEG, whatever type it is served with.
  reader.readAsDataURL(new Blob([blob], { type: 'image/jpeg' }));
});

function toBlob(dataUrl) {
  const [, base64] = /^data:image\/jpeg;base64,(.+)$/.exec(dataUrl ?? '') ?? [];
  return base64 ? new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }) : null;
}

function checkReady() {
  if (!state.ready) throw new Error('Your wardrobe is still loading. Try again in a moment.');
}

// Saves everything to one file. Resolves to the number of photos that could not be read.
export async function saveBackup(onProgress) {
  checkReady();
  const { items, lookbook, diary, settings } = state;
  const photos = [...items, ...lookbook].map((row) => row.photo).filter(Boolean);
  const head = { app: 'wardrobe', version: BACKUP_VERSION, savedOn: localDate(), settings, items, lookbook, diary };
  // Built from parts, so the whole file is never one huge string.
  const parts = [JSON.stringify(head).slice(0, -1), ',"photos":{'];
  let saved = 0;
  let missing = 0;
  for (const [i, id] of photos.entries()) {
    onProgress(i + 1, photos.length);
    try {
      const url = await toDataUrl(await platform.readPhoto(id));
      parts.push(`${saved ? ',' : ''}${JSON.stringify(id)}:${JSON.stringify(url)}`);
      saved += 1;
    } catch {
      missing += 1;
    }
  }
  parts.push('}}');
  await platform.saveFile(`wardrobe-${localDate()}.json`, new Blob(parts, { type: 'application/json' }));
  return missing;
}

// Adds what is not here yet, so loading the same file again continues where it stopped.
// missing: what was added without its photo, because the file does not have it.
export async function loadBackup(file, onProgress) {
  const { settings, items, lookbook, diary, photos } = readBackup(await file.text());
  checkReady();
  const rows = [['items', items], ['lookbook', lookbook], ['diary', diary]].flatMap(([collection, list]) => {
    const here = new Map(state[collection].map((row) => [row.id, row]));
    // A row that came without its photo gets it from a file that does have it.
    return list.filter(({ id, data }) => !here.has(id) || (data.photo && !here.get(id).photo && photos[data.photo])
      || (collection === 'diary' && Object.keys(data.outfits).some((key) => !here.get(id).outfits?.[key])))
      .map((row) => ({ ...row, collection, known: here.has(row.id) }));
  });
  let done = 0;
  const missing = [];
  let error;
  setAdding(true);
  try {
    await fillSettings(settings);
    const failed = await inBatches(rows, async ({ collection, id, data, known }) => {
      const { photo, ...rest } = data;
      const blob = toBlob(photos[photo]);
      // Everything else about a piece that is here already stays as it is.
      const save = collection === 'diary' ? addDay({ id, data }) : known && collection === 'items' ? blob && addOwnPhoto(id, blob) : savePhotoRow(collection, id, blob, rest);
      await Promise.resolve(save).catch((e) => { error = e; throw e; });
      done += 1;
      if (photo && !blob) missing.push(collection === 'items' ? itemName(data) : 'lookbook photo');
      onProgress(done, rows.length);
    }, 3);
    return { added: done, failed, missing, error };
  } finally {
    setAdding(false);
  }
}
