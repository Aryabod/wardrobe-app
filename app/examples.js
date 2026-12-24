// Gives the example photos the colour of the piece they stand in for. Their sources are listed in NOTICE.
import { COLOURS } from './core/vocabulary.js';

const pictures = new Map();

async function paint(name, colour) {
  const res = await fetch(new URL(`./examples/${name}.webp`, import.meta.url));
  if (!res.ok) throw new Error(`${name} could not be read (${res.status})`);
  const photo = await createImageBitmap(await res.blob());
  const canvas = Object.assign(document.createElement('canvas'), { width: photo.width, height: photo.height });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(photo, 0, 0);
  photo.close();
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const paints = [1, 3, 5].map((i) => parseInt(COLOURS[colour ?? 'grey'].slice(i, i + 2), 16));
  for (let i = 0; i < data.length; i += 4) {
    // The files are grey: 128 is the plain fabric, the rest its folds and seams.
    const shade = (data[i] - 128) / 50;
    paints.forEach((value, c) => { data[i + c] = value * (1 + shade * 0.14) + shade * 9; });
  }
  ctx.putImageData(pixels, 0, 0);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve); });
  return URL.createObjectURL(blob);
}

// Resolves to an address that works as long as the page is open.
export function exampleUrl(name, colour) {
  const key = `${name} ${colour}`;
  if (!pictures.has(key)) {
    pictures.set(key, paint(name, colour).catch((e) => {
      pictures.delete(key);
      throw e;
    }));
  }
  return pictures.get(key);
}
