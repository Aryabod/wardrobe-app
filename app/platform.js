// Thin wrapper around the artifact runtime. Nothing else in the app touches it directly.

const NAMES = { db: 'Your storage', assets: 'Photo storage', sample: 'Styling advice', mcp: 'The calendar', downloads: 'Saving files' };

async function use(name) {
  const api = await globalThis.claude?.use(name);
  if (!api) throw new Error(`${NAMES[name]} is not available right now. Reload the page to try again.`);
  return api;
}

export const doc = async (path) => (await use('db')).doc(path);
export const collection = async (path) => (await use('db')).collection(path);

export const photoUrl = (id) => `/_blob/${id}`;

const MAX_SIDE = 900;

export async function compressPhoto(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This photo could not be read.'); });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  // JPEG has no transparency; without this, cut-out photos get a black background.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7));
  if (!blob) throw new Error('Could not compress this photo');
  return blob;
}

export async function uploadPhoto(blob) {
  return (await (await use('assets')).upload(blob)).id;
}

export async function readPhoto(id) {
  const res = await fetch(photoUrl(id));
  if (!res.ok) throw new Error(`Photo could not be read (${res.status})`);
  return res.blob();
}

export async function deletePhoto(id) {
  await (await use('assets')).delete(id);
}

// waits: seconds to wait before each new try when too many questions were asked in a short time.
export async function askJson(prompt, options, waits = []) {
  const sample = await use('sample');
  try {
    return await sample.json(prompt, options);
  } catch (e) {
    if (e?.code !== 'rate_limited' || e.reason === 'usage_limit' || !waits.length) throw e;
    await new Promise((resolve) => { setTimeout(resolve, waits[0] * 1000); });
    return askJson(prompt, options, waits.slice(1));
  }
}

// Asks about photos and resolves to plain text.
export async function ask(prompt, options) {
  const sample = await use('sample');
  const { images: allowed } = await sample.limits();
  if (!allowed) throw new Error('Photos cannot be read here.');
  return (await sample(prompt, { ...options, images: options.images.slice(0, allowed.maxCount) })).text;
}

export async function searchJson(prompt) {
  const sample = await use('sample');
  // Without this check the option is ignored and the answer comes from memory.
  if (!(await sample.limits()).webSearch) throw new Error('Web search is not available here.');
  return sample.json(prompt, { webSearch: true, cache: false });
}

export async function calendar(tool, input) {
  const result = await (await use('mcp')).callTool('Google Calendar', tool, input);
  return result.payload;
}

export async function saveFile(filename, data) {
  return (await use('downloads')).save({ filename, data });
}
