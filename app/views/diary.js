import { $, dayName, h, capital, openTab, renderList, run, titleOf, twoTap } from '../ui.js';
import { state, cleanItems, typedItems } from '../store.js';
import { forgetOutfit, showOutfit } from '../stylist.js';
import { entriesOf } from '../core/diary.js';
import { localDate } from '../core/dates.js';
import { inOrder } from '../core/outfits.js';
import { openEditor } from './editor.js';
import { empty } from './items.js';
import { outfitPicture } from './outfit.js';

const PAGE = 20;
let shown = PAGE;

// The names of what cannot be worn now, or an empty text.
export const notClean = (items) => items.filter(({ id }) => !cleanItems().some((item) => item.id === id)).map(titleOf).join(', ');

function fillEntry(el, { date, key, occasion, style, ids }) {
  const items = inOrder(typedItems().filter(({ id }) => ids.includes(id)));
  const gone = ids.length - items.length;
  const dirty = notClean(items);
  // Drawn again only when something in it changed, so photos do not flicker.
  const now = JSON.stringify([items, dirty, gone, date === localDate()]);
  if (el.dataset.now === now) return;
  el.dataset.now = now;
  const again = h('button', {
    textContent: 'Wear again',
    onclick: () => run(again, async () => {
      await showOutfit({ ids, title: 'Worn before', why: `You wore this on ${dayName(date)}.`, tip: '' }, { occasion, style });
      openTab('today');
    }),
  });
  el.replaceChildren(...[
    h('div', { className: 'head' }, h('h2', { textContent: dayName(date, 'short') }), h('span', { className: 'soft small', textContent: [occasion, style].filter(Boolean).map(capital).join(', ') })),
    items.length > 0 && outfitPicture(items, (item) => openEditor(item.id)),
    gone > 0 && h('p', { className: 'soft small', textContent: `No longer in your wardrobe: ${gone}` }),
    dirty && h('p', { className: 'soft small', textContent: `Not clean or not here: ${dirty}` }),
    h('div', { className: 'actions' }, !gone && !dirty && date !== localDate() && again,
      twoTap({ className: 'text danger', textContent: 'Remove' }, 'Tap again', () => forgetOutfit({ date, key }))),
  ].filter(Boolean));
}

export function renderDiary() {
  const entries = entriesOf(state.diary);
  $('no-diary').hidden = !state.ready || entries.length > 0;
  renderList($('days'), entries.slice(0, shown).map((entry) => ({ ...entry, id: `${entry.date} ${entry.key}` })), () => h('article', { className: 'card day' }), fillEntry);
  $('more-days').hidden = entries.length <= shown;
}

export const diaryView = () => h('div', { id: 'diary' },
  h('div', { id: 'days' }),
  h('button', { id: 'more-days', textContent: 'Show more', onclick: () => { shown += PAGE; renderDiary(); } }),
  empty('no-diary', 'today', 'No outfits yet', 'Every outfit you log with “Wear this” is kept here, so you can wear it again.'));
