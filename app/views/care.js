import { $, h, label, segments, picture, updatePicture, renderList, run, say, problem, twoTap } from '../ui.js';
import { icon } from '../icons.js';
import { state, laundryItems, rewearItems, washItems, wornItems } from '../store.js';
import { toIron, reminderIsCurrent, syncReminder } from '../reminder.js';
import { localDate, nextSaturday } from '../core/dates.js';
import { itemName, tileContent, updateTile } from './items.js';

let part = 'laundry';

const boxes = () => [...$('laundry-list').querySelectorAll('input')];
const selected = () => boxes().filter((box) => box.checked).map((box) => box.closest('label').dataset.id);

function updateButtons() {
  const count = selected().length;
  $('wash-actions').hidden = !boxes().length;
  $('select-all').hidden = !boxes().length;
  $('wash-selected').disabled = !count;
  $('wear-again').disabled = !count;
  $('wash-selected').textContent = count ? `Mark ${count} washed` : 'Mark washed';
  $('select-all').textContent = count === boxes().length ? 'Select none' : 'Select all';
}

let syncing = false;
let syncProblem = '';
let attempted = '';

const listKey = () => [localDate(), ...toIron().map((item) => item.id).sort()].join();

async function sync() {
  syncing = true;
  syncProblem = '';
  attempted = listKey();
  renderCare();
  try {
    await syncReminder();
  } catch (e) {
    syncProblem = problem(e);
  }
  syncing = false;
  renderCare();
  keepReminder();
}

let timer;
// Updates the calendar a moment after the list last changed. A failed list is tried again only by hand.
export function keepReminder() {
  clearTimeout(timer);
  if (!state.ready || syncing || reminderIsCurrent() || attempted === listKey()) return;
  timer = setTimeout(sync, 3000);
}

function reminderText(count) {
  if (syncing) return 'Updating your calendar…';
  if (syncProblem) return `The calendar was not updated. ${syncProblem}`;
  if (!count) return 'No reminder needed this week.';
  return reminderIsCurrent() ? 'In your calendar for Saturday at 9:00.' : 'Not in your calendar yet.';
}

export function renderCare() {
  $('laundry').hidden = part !== 'laundry';
  $('ironing').hidden = part !== 'ironing';

  const dirty = laundryItems();
  renderList(
    $('laundry-list'),
    dirty,
    (item) => h('label', { className: 'tile' }, ...tileContent(item), h('input', { type: 'checkbox', className: 'pick', onchange: updateButtons })),
    updateTile,
  );
  $('no-laundry').hidden = !state.ready || dirty.length > 0;
  $('wash-everything').hidden = !wornItems().length;
  updateButtons();

  const iron = toIron();
  const day = new Date(`${nextSaturday(localDate())}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  $('iron-day').textContent = day;
  $('reminder-text').textContent = reminderText(iron.length);
  $('reminder-again').hidden = syncing || !iron.length || reminderIsCurrent();
  $('iron-list').hidden = !iron.length;
  renderList(
    $('iron-list'),
    iron,
    (item) => h('li', { className: 'row thumb' }, h('span'), picture(item)),
    (el, item) => {
      el.firstChild.textContent = label(itemName(item));
      updatePicture(el, item);
    },
  );
  $('no-ironing').hidden = !state.ready || iron.length > 0;
}

const empty = (id, name, title, text) => h('div', { id, className: 'empty' }, icon(name), h('h2', { textContent: title }), h('p', { textContent: text }));

export function setupCare() {
  // A button that does the same with every selected item.
  const forSelected = (props, action) => {
    const button = h('button', {
      ...props,
      onclick: async () => {
        await run(button, async () => {
          const failed = await action(selected());
          if (failed) say(`${failed} could not be saved. Try again.`);
        });
        updateButtons();
      },
    });
    return button;
  };
  const wash = forSelected({ id: 'wash-selected', className: 'primary' }, washItems);
  const rewear = forSelected({ id: 'wear-again', textContent: 'Wear again' }, rewearItems);
  const everything = twoTap({ className: 'text', textContent: 'I washed everything' }, 'Tap again if all is washed', async () => {
    const failed = await washItems(wornItems().map((item) => item.id));
    if (failed) say(`${failed} could not be saved. Try again.`);
  });
  const all = h('button', {
    id: 'select-all',
    className: 'text',
    onclick: () => {
      const on = selected().length < boxes().length;
      for (const box of boxes()) box.checked = on;
      updateButtons();
    },
  });
  $('care').append(
    segments('care-part', 'Show', ['laundry', 'ironing'], (value) => { part = value; renderCare(); }),
    h('div', { id: 'laundry' },
      h('div', { id: 'laundry-list', className: 'grid' }),
      h('div', { id: 'wash-actions', className: 'actions' }, wash, rewear),
      empty('no-laundry', 'drop', 'Everything is clean', 'Items show up here when they reach their wear limit.'),
      h('div', { id: 'wash-everything', className: 'actions' }, all, everything)),
    h('div', { id: 'ironing' },
      h('div', { className: 'card' },
        h('h2', { id: 'iron-day' }),
        h('p', { id: 'reminder-text', className: 'soft', role: 'status' }),
        h('button', { id: 'reminder-again', className: 'text', textContent: 'Update calendar', onclick: sync })),
      h('ul', { id: 'iron-list', className: 'group' }),
      empty('no-ironing', 'check', 'Nothing to iron', 'Items that need ironing show up here after you mark them washed.')),
  );
}
