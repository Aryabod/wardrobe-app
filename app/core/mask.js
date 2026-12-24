// Turns a raw foreground map (size x size, any range) into opacity from 0 to 255 plus the box around the
// piece. Returns null when nothing clear was found.
export function cleanMask(raw, size) {
  let low = Infinity;
  let high = -Infinity;
  for (const value of raw) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (!(high - low > 0.3)) return null;
  // Soft around the edge, clear on both sides of it.
  const alpha = Uint8ClampedArray.from(raw, (value) => 255 * (((value - low) / (high - low) - 0.35) / 0.3));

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

// Groups of pixels that touch each other, as lists of positions.
function findParts(alpha, size) {
  const seen = new Uint8Array(alpha.length);
  const parts = [];
  for (let start = 0; start < alpha.length; start += 1) {
    if (seen[start] || !alpha[start]) continue;
    seen[start] = 1;
    const part = [start];
    for (let n = 0; n < part.length; n += 1) {
      const i = part[n];
      const x = i % size;
      for (const next of [x > 0 && i - 1, x < size - 1 && i + 1, i >= size && i - size, i + size < alpha.length && i + size]) {
        if (next !== false && !seen[next] && alpha[next]) {
          seen[next] = 1;
          part.push(next);
        }
      }
    }
    parts.push(part);
  }
  return parts;
}
