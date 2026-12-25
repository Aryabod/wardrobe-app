import { $, dayName, h, segments, picture, titleOf, updatePicture, renderList, run, say, problem, twoTap } from '../ui.js';
import { state, ironItems, laundryItems, rewearItems, washItems, wornItems } from '../store.js';
import { toIron, reminderIsCurrent, syncReminder, wantedText } from '../reminder.js';
import { localDate, nextSaturday } from '../core/dates.js';
import { empty, tileContent, updateTile } from './items.js';

let part = 'laundry';

// A list to tick, with the buttons that work on what is ticked.
const LISTS = {
  'laundry-list': { actions: 'wash-actions', main: 'wash-selected', text: 'washed', all: 'select-all' },
  'iron-list': { actions: 'iron-actions', main: 'iron-selected', text: 'ironed', all: 'iron-all' },
};
const boxes = (id) => [...$(id).querySelectorAll('input')];
const selected = (id) => boxes(id).filter((box) => box.checked).map((box) => box.closest('[data-id]').dataset.id);

function updateButtons() {
  for (const [id, { actions, main, text, all }] of Object.entries(LISTS)) {
    const count = selected(id).length;
    $(actions).hidden = !boxes(id).length;
    $(all).hidden = !boxes(id).length;
    for (const button of $(actions).querySelectorAll('button')) button.disabled = !count && button.id !== all;
    $(main).textContent = count ? `Mark ${count} ${text}` : `Mark ${text}`;
    $(all).textContent = count === boxes(id).length ? 'Select none' : 'Select all';
  }
}

let timer;
let syncing = false;
let syncProblem = '';
let attempted = '';

const listKey = () => `${localDate()} ${wantedText()}`;

async function sync() {
  clearTimeout(timer);
  syncing = true;
  syncProblem = '';
  attempted = listKey();
  renderCare();
  try {
    await syncReminder();
    // So a list that changes back later is saved again.
    attempted = '';
  } catch (e) {
    syncProblem = problem(e);
  }
  syncing = false;
  renderCare();
  keepReminder();
}

// Updates the calendar a moment after the list last changed. A failed list is tried again only by hand.
export function keepReminder() {
  clearTimeout(timer);
  // Of two open devices, only the one in use does this.
  if (!state.ready || document.hidden || syncing || reminderIsCurrent() || attempted === listKey()) return;
  timer = setTimeout(sync, 3000);
}

function reminderText(count) {
  if (syncing) return 'Updating your calendar…';
  if (syncProblem && !reminderIsCurrent()) return `The calendar was not updated. ${syncProblem}`;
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

  const iron = toIron();
  $('iron-day').textContent = dayName(nextSaturday(localDate()));
  $('reminder-text').textContent = reminderText(iron.length);
  $('reminder-again').hidden = syncing || reminderIsCurrent();
  $('iron-list').hidden = !iron.length;
  renderList(
    $('iron-list'),
    iron,
    (item) => h('li', {}, h('label', { className: 'row thumb' }, h('span'), picture(item), h('input', { type: 'checkbox', className: 'tick', onchange: updateButtons }))),
    (el, item) => {
      el.querySelector('span').textContent = titleOf(item);
      updatePicture(el, item);
    },
  );
  $('no-ironing').hidden = !state.ready || iron.length > 0;
  updateButtons();
}

export function setupCare() {
  // A button that does the same with every selected item.
  const forSelected = (list, props, action) => {
    const button = h('button', {
      ...props,
      onclick: async () => {
        await run(button, async () => {
          const failed = await action(selected(list));
          if (failed) say(`${failed} could not be saved. Try again.`);
        });
        updateButtons();
      },
    });
    return button;
  };
  const wash = forSelected('laundry-list', { id: 'wash-selected', className: 'primary' }, washItems);
  const rewear = forSelected('laundry-list', { id: 'wear-again', textContent: 'Wear again' }, rewearItems);
  const ironed = forSelected('iron-list', { id: 'iron-selected', className: 'primary' }, ironItems);
  const everything = twoTap({ className: 'text', textContent: 'I washed everything' }, 'Tap again if all is washed', async () => {
    const failed = await washItems(wornItems().map((item) => item.id));
    if (failed) say(`${failed} could not be saved. Try again.`);
  });
  const selectAll = (id, list) => h('button', {
    id,
    className: 'text',
    onclick: () => {
      const on = selected(list).length < boxes(list).length;
      for (const box of boxes(list)) box.checked = on;
      updateButtons();
    },
  });
  $('care').append(
    segments('care-part', 'Show', ['laundry', 'ironing'], (value) => { part = value; renderCare(); }),
    h('div', { id: 'laundry' },
      h('div', { id: 'laundry-list', className: 'grid' }),
      h('div', { id: 'wash-actions', className: 'actions' }, wash, rewear),
      empty('no-laundry', 'drop', 'Everything is clean', 'Items show up here when they reach their wear limit.'),
      h('div', { id: 'wash-everything', className: 'actions' }, selectAll('select-all', 'laundry-list'), everything)),
    h('div', { id: 'ironing' },
      h('div', { className: 'card' },
        h('h2', { id: 'iron-day' }),
        h('p', { id: 'reminder-text', className: 'soft', role: 'status' }),
        h('button', { id: 'reminder-again', className: 'text', textContent: 'Update calendar', onclick: sync })),
      h('ul', { id: 'iron-list', className: 'group' }),
      h('div', { id: 'iron-actions', className: 'actions' }, ironed, selectAll('iron-all', 'iron-list')),
      empty('no-ironing', 'check', 'Nothing to iron', 'Items that need ironing show up here after you mark them washed.')),
  );
}
