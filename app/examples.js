// Gives the example photos the colour of the piece they stand in for. Their sources are listed in NOTICE.
import { COLOURS } from './core/vocabulary.js';
import { isSecondColour } from './core/examples.js';

const pictures = new Map();

const parts = (colour) => [1, 3, 5].map((i) => parseInt(COLOURS[colour].slice(i, i + 2), 16));

async function paint(name, { colour, colour2, pattern }) {
  const res = await fetch(new URL(`./examples/${name}.webp`, import.meta.url));
  if (!res.ok) throw new Error(`${name} could not be read (${res.status})`);
  const photo = await createImageBitmap(await res.blob());
  const canvas = Object.assign(document.createElement('canvas'), { width: photo.width, height: photo.height });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(photo, 0, 0);
  photo.close();
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const main = parts(colour ?? 'grey');
  // With only the pattern known, it still has to show.
  const second = parts(colour2 ?? (colour === 'white' ? 'grey' : 'white'));
  for (let i = 0; i < data.length; i += 4) {
    // The files are grey: 128 is the plain fabric, the rest its folds and seams.
    const shade = (data[i] - 128) / 50;
    const place = i / 4;
    const paints = isSecondColour(pattern, (place % canvas.width) / canvas.width, place / canvas.width / canvas.height) ? second : main;
    paints.forEach((value, c) => { data[i + c] = value * (1 + shade * 0.14) + shade * 9; });
  }
  ctx.putImageData(pixels, 0, 0);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve); });
  return URL.createObjectURL(blob);
}

// Resolves to an address that works as long as the page is open.
export function exampleUrl(name, item) {
  const key = [name, item.colour, item.colour2, item.pattern].join(' ');
  if (!pictures.has(key)) {
    pictures.set(key, paint(name, item).catch((e) => {
      pictures.delete(key);
      throw e;
    }));
  }
  return pictures.get(key);
}
