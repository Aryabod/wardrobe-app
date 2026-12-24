// Removes the background from a photo, on the device itself. The files in cutout/ are listed in NOTICE.
import { cleanMask } from './core/mask.js';

const SIZE = 320;
const MAX_SIDE = 640;
// The averages and spreads the model was trained with, for red, green and blue.
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

const LOAD_SECONDS = 120;

let tries = 0;

async function setUp() {
  tries += 1;
  const folder = new URL('./cutout/', import.meta.url).href;
  const file = async (name) => {
    const res = await fetch(folder + name);
    if (!res.ok) throw new Error(`${name} could not be read (${res.status})`);
    return res.arrayBuffer();
  };
  // A browser remembers a script that did not load, so every try has its own address. The big files are here before
  // the library starts, since it cannot start again after a failed download.
  const [ort, wasm, model] = await Promise.all([
    import(`./cutout/ort.wasm.min.mjs#${tries}`), file('ort-wasm-simd-threaded.wasm'), file('u2netp.onnx'),
  ]);
  Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { mjs: `${folder}ort-wasm-simd-threaded.mjs#${tries}` }, wasmBinary: wasm });
  return { ort, session: await ort.InferenceSession.create(new Uint8Array(model)) };
}

let loading;
// About 19 MB, so only loaded when the first photo needs it. A stalled download is given up.
function load() {
  if (loading) return loading;
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(reject, LOAD_SECONDS * 1000, new Error('Too slow')); });
  loading = Promise.race([setUp(), late]).catch((cause) => {
    loading = null;
    // The other photos would fail the same way.
    throw Object.assign(new Error('The cut-out tool did not load. Try again on a better connection.', { cause }), { stop: true });
  }).finally(() => clearTimeout(timer));
  return loading;
}

function canvas(width, height) {
  const el = Object.assign(document.createElement('canvas'), { width, height });
  return [el, el.getContext('2d', { willReadFrequently: true })];
}

function readPixels(data) {
  const values = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    for (let c = 0; c < 3; c += 1) values[c * SIZE * SIZE + i] = (data[i * 4 + c] / 255 - MEAN[c]) / SPREAD[c];
  }
  return values;
}

// Resolves to a picture of only the piece, cropped to it, or null when no piece stands out.
// shortcut: runs on the page's own thread, so taps wait up to a second per photo. Use a worker if that annoys.
export async function cutOut(blob) {
  const { ort, session } = await load();
  const photo = await createImageBitmap(blob);
  try {
    const [small, ctx] = canvas(SIZE, SIZE);
    ctx.drawImage(photo, 0, 0, SIZE, SIZE);
    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
    const input = new ort.Tensor('float32', readPixels(data), [1, 3, SIZE, SIZE]);
    const output = await session.run({ [session.inputNames[0]]: input });
    const mask = cleanMask(output[session.outputNames[0]].data, SIZE, data);
    if (!mask) return null;

    const pixels = ctx.createImageData(SIZE, SIZE);
    mask.alpha.forEach((value, i) => { pixels.data[i * 4 + 3] = value; });
    ctx.putImageData(pixels, 0, 0);

    const { left, top, right, bottom } = mask.box;
    const crop = [left * photo.width, top * photo.height, (right - left) * photo.width, (bottom - top) * photo.height]
      .map((value) => value / SIZE);
    const scale = Math.min(1, MAX_SIDE / Math.max(crop[2], crop[3]));
    const [result, draw] = canvas(Math.round(crop[2] * scale), Math.round(crop[3] * scale));
    draw.drawImage(small, left, top, right - left, bottom - top, 0, 0, result.width, result.height);
    draw.globalCompositeOperation = 'source-in';
    draw.drawImage(photo, ...crop, 0, 0, result.width, result.height);
    // Browsers that cannot write WebP give a PNG, which is transparent too.
    const cut = await new Promise((resolve) => { result.toBlob(resolve, 'image/webp', 0.85); });
    if (!cut) throw new Error('This cut-out could not be saved. Try again.');
    return cut;
  } finally {
    photo.close();
  }
}
