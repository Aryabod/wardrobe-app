import { h, picture, run, say } from '../ui.js';
import { state, soilItems, typedItems } from '../store.js';
import { inLaundry, wearLimit } from '../core/laundry.js';
import { inOrder } from '../core/outfits.js';
import { choose, likelyClothes, question, saveFeeling, wearYesterday } from '../stylist.js';
import { tickClothes } from './outfit.js';

const answered = () => choose({ asked: true });

const button = (text, action, className = '') => {
  const el = h('button', { className, textContent: text, onclick: () => run(el, action) });
  return el;
};

const card = (title, text, ...content) => h('div', { id: 'question', className: 'card' },
  h('h2', { textContent: title }), text && h('p', { className: 'soft', textContent: text }), ...content);

// Saves in the card itself, which stays when that fails.
const later = (action) => (ids) => action(ids).then(answered).catch((e) => say(e.message));

function pickYesterday(last) {
  tickClothes({
    title: 'What you wore', note: 'Tick everything you had on yesterday.', items: likelyClothes(), onpicked: later((ids) => wearYesterday(ids, last)),
  });
}

function pickLaundry() {
  const items = likelyClothes().filter((item) => wearLimit(item, state.settings.limits) !== null && !inLaundry(item, state.settings.limits));
  tickClothes({
    title: 'In the laundry',
    note: 'Tick what is not clean any more.',
    items,
    onpicked: later(async (ids) => { if (await soilItems(ids)) throw new Error('Not everything was saved. Try again.'); }),
  });
}

// One question at a time, about the day before. It never comes back the same day.
export function questionView() {
  const asked = question();
  if (!asked) return null;
  const skip = button('Skip', answered);
  if (asked.kind === 'felt') {
    const answer = (text, felt) => button(text, () => saveFeeling(asked.entry, felt).then(answered));
    return card('Were you warm enough yesterday?', '',
      h('div', { className: 'actions' }, answer('Too cold', 'cold'), answer('Just right', 'fine'), answer('Too warm', 'warm')));
  }
  if (asked.kind === 'laundry') {
    return card('It has been a while', 'Tick what is in the laundry, so outfits only use clean clothes.',
      h('div', { className: 'actions' }, button('Choose', async () => pickLaundry(), 'primary'), skip));
  }
  const items = inOrder(typedItems().filter(({ id }) => asked.ids?.includes(id)));
  if (!items.length) {
    return card('What did you wear yesterday?', 'This keeps your laundry list right.',
      h('div', { className: 'actions' }, button('Choose', async () => pickYesterday(asked), 'primary'), skip));
  }
  return card('Did you wear this yesterday?', '',
    h('div', { className: 'strip' }, ...items.map((item) => picture(item))),
    h('div', { className: 'actions' },
      button('Yes', () => wearYesterday(items.map(({ id }) => id), asked).then(answered), 'primary'),
      button('Other clothes', async () => pickYesterday(asked)), skip));
}
