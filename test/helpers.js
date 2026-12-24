// Stands in for the page. Everything the app creates ends up in made.
export function fakePage() {
  const made = [];
  const element = () => {
    const el = { dataset: {}, style: { setProperty() {} }, classList: { toggle() {} }, append() {}, replaceChildren() {}, setAttribute() {} };
    made.push(el);
    return el;
  };
  return { made, element };
}

let next = 1;
export const item = (type, more = {}) => ({
  id: `i${next++}`, type, colour: 'black', warmth: 'medium', formality: 'casual', seasons: [], needsIroning: false, ...more,
});
