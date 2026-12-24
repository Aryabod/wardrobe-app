// Whether a new piece is worth buying. similar and matches count clothes the person owns.
// compared: whether its colour is known, without which nothing can be called similar.
export function verdict(similar, matches, compared = true) {
  if (similar > 1) return { title: 'Probably not', text: `You own ${similar} that are almost the same.` };
  if (similar) return { title: 'Think twice', text: 'You own one that is almost the same.' };
  const goes = `It goes with ${matches || 'none'} of your clothes.`;
  return { title: matches > 2 ? 'Good buy' : 'Hard to combine', text: matches > 2 && compared ? `Nothing like it yet. ${goes}` : goes };
}
