// Pieces that are nearly the same as one with these tags. Different example pictures mean different pieces.
export const similarItems = ({ type, colour, example }, items) => items
  .filter((item) => colour && item.type === type && item.colour === colour
    && (!example || !item.example || item.example === example));

// Whether a new piece is worth buying. similar and matches count clothes the person owns.
export function verdict(similar, matches) {
  if (similar > 1) return { title: 'Probably not', text: `You own ${similar} that are almost the same.` };
  if (similar) return { title: 'Think twice', text: 'You own one that is almost the same.' };
  const goes = `It goes with ${matches || 'none'} of your clothes.`;
  return { title: matches > 2 ? 'Good buy' : 'Hard to combine', text: matches > 2 ? `Nothing like it yet. ${goes}` : goes };
}
