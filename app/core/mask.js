// Turns a raw foreground map (size x size, any range) into opacity from 0 to 255 plus the box around the
// piece. Returns null when nothing clear was found. pixels is the photo at the same size, as red, green, blue, opacity.
export function cleanMask(raw, size, pixels) {
  let low = Infinity;
  let high = -Infinity;
  for (const value of raw) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (!(high - low > 0.3)) return null;
  // Soft around the edge, clear on both sides of it.
  const level = raw.map((value) => (value - low) / (high - low));
  const alpha = Uint8ClampedArray.from(level, (value) => 255 * ((value - 0.35) / 0.3));
  addMissed(alpha, level, size, pixels);

  const parts = findParts(alpha, size);
  const largest = Math.max(0, ...parts.map((part) => part.length));
  if (largest < size * size * 0.02) return null;
  const box = { left: size, top: size, right: 0, bottom: 0 };
  for (const part of parts) {
    // Loose bits are background. A second shoe is about as big as the first.
    const keep = part.length > largest * 0.1;
    for (const i of part) {
      if (!keep) alpha[i] = 0;
      else {
        const x = i % size;
        const y = Math.floor(i / size);
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x + 1);
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y + 1);
      }
    }
  }
  return { alpha, box };
}

const middle = (values) => values.sort((a, b) => a - b)[values.length >> 1];

// White leather on a white background is easily taken for background. On a plain background, a part comes back when
// two things agree: its outline separates it from the edge of the photo, and the map was not sure about it.
// The map is sure about shadows and real openings, so those stay out.
function addMissed(alpha, level, size, pixels) {
  const border = [];
  for (let i = 0; i < size; i += 1) border.push(i, (size - 1) * size + i, i * size, i * size + size - 1);
  const colour = [0, 1, 2].map((c) => middle(border.map((i) => pixels[i * 4 + c])));
  const apart = (i, other) => Math.max(...[0, 1, 2].map((c) => Math.abs(pixels[i * 4 + c] - other(c))));
  const fromBackground = (i) => apart(i, (c) => colour[c]);
  if (border.filter((i) => fromBackground(i) < 12).length < border.length * 0.9) return;

  // Spreads from the edge of the photo, and stops at the piece and at every clear change of colour.
  const missed = new Uint8Array(alpha.length).fill(1);
  const open = (i) => missed[i] && alpha[i] < 128 && fromBackground(i) < 60;
  const outside = [];
  const reach = (i) => { missed[i] = 0; outside.push(i); };
  for (const i of border) if (open(i)) reach(i);
  for (let n = 0; n < outside.length; n += 1) {
    const i = outside[n];
    for (const next of neighbours(i, size)) if (open(next) && apart(i, (c) => pixels[next * 4 + c]) < 6) reach(next);
  }
  for (let i = 0; i < alpha.length; i += 1) if (alpha[i] === 255) missed[i] = 0;

  // Without the thin line around every piece, where its colour mixes with the background, and without strips of
  // shadow next to it: a part counts when it is at least 11 pixels thick somewhere.
  const thick = spread(spread(missed, size, 0, 2), size, 1, 2);
  const core = spread(missed, size, 0, 5);
  for (const part of findParts(thick, size)) {
    // An opening, such as inside a rolled belt, has the colour of the background itself.
    const differs = middle(part.map(fromBackground)) > 12;
    if (differs && part.some((i) => core[i]) && middle(part.map((i) => level[i])) > 0.02) for (const i of part) alpha[i] = 255;
  }
}

// Grows the areas with this value to every side.
function spread(map, size, value, by) {
  const grown = map.slice();
  for (let i = 0; i < map.length; i += 1) {
    if (map[i] !== value) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    for (let v = Math.max(0, y - by); v <= Math.min(size - 1, y + by); v += 1) {
      grown.fill(value, v * size + Math.max(0, x - by), v * size + Math.min(size, x + by + 1));
    }
  }
  return grown;
}

const neighbours = (i, size) => [i % size > 0 && i - 1, i % size < size - 1 && i + 1, i >= size && i - size, i + size < size * size && i + size]
  .filter((next) => next !== false);

// Groups of pixels that touch each other, as lists of positions.
function findParts(alpha, size) {
  const seen = new Uint8Array(alpha.length);
  const parts = [];
  for (let start = 0; start < alpha.length; start += 1) {
    if (seen[start] || !alpha[start]) continue;
    seen[start] = 1;
    const part = [start];
    for (let n = 0; n < part.length; n += 1) {
      for (const next of neighbours(part[n], size)) {
        if (!seen[next] && alpha[next]) {
          seen[next] = 1;
          part.push(next);
        }
      }
    }
    parts.push(part);
  }
  return parts;
}
