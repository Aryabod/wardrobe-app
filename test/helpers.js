let next = 1;
export const item = (type, more = {}) => ({
  id: `i${next++}`, type, colour: 'black', warmth: 'medium', formality: 'casual', seasons: [], needsIroning: false, ...more,
});
