import { $, compact, dayName, h, problem } from './ui.js';
import { icon } from './icons.js';
import { state, start, laundryItems } from './store.js';
import { toIron } from './reminder.js';
import { isAhead, lookAhead, todayPlan } from './stylist.js';
import { setupSheet } from './sheets.js';
import { prepare, renderToday } from './views/today.js';
import { setupItems, renderItems } from './views/items.js';
import { setupEditor, renderEditor } from './views/editor.js';
import { setupCare, renderCare, keepReminder } from './views/care.js';
import { setupShop, renderShop } from './views/shop.js';
import { setupSettings, renderSettings } from './views/settings.js';

const count = (n) => `${n} ${n === 1 ? 'item' : 'items'}`;
const TABS = {
  today: { title: 'Today', render: renderToday, summary: () => dayName(todayPlan().date) },
  items: { title: 'Wardrobe', render: renderItems, summary: () => count(state.items.length) },
  care: { title: 'Care', render: renderCare, summary: () => `${laundryItems().length} to wash, ${toIron().length} to iron` },
  shop: { title: 'Shop', render: renderShop, summary: () => 'Before you buy' },
};

let tab = 'today';
let trouble = '';

function render() {
  const shown = compact() ? 'today' : tab;
  document.body.classList.toggle('compact', compact());
  // The compact view is always about today.
  if (compact()) lookAhead(false);
  for (const name of Object.keys(TABS)) $(name).hidden = name !== shown;
  for (const button of document.querySelectorAll('nav button')) {
    if (button.dataset.tab === shown) button.ariaCurrent = 'page';
    else button.removeAttribute('aria-current');
  }
  $('add').hidden = shown !== 'items';
  $('title').textContent = shown === 'today' && isAhead() ? 'Tomorrow' : TABS[shown].title;
  $('summary').textContent = trouble || (state.ready ? TABS[shown].summary() : 'Loading your wardrobe…');
  $('care-count').textContent = laundryItems().length || '';
  TABS[shown].render();
  renderEditor();
  renderSettings();
  prepare();
  keepReminder();
}

function show(name) {
  tab = name;
  render();
  scrollTo(0, 0);
}

for (const [name, { title }] of Object.entries(TABS)) {
  const button = h('button', { onclick: () => show(name) }, icon(name), title,
    name === 'care' ? h('span', { id: 'care-count', className: 'badge' }) : null);
  button.dataset.tab = name;
  document.querySelector('nav').append(button);
}
$('open-settings').append(icon('settings'));
$('open-settings').onclick = () => $('settings').showModal();
document.querySelectorAll('dialog').forEach(setupSheet);
setupItems();
setupEditor();
setupCare();
setupShop();
setupSettings();
render();
addEventListener('hashchange', render);
// The app can stay open overnight.
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

const slow = setTimeout(() => {
  trouble = 'Your data can’t be reached yet. Still trying…';
  render();
}, 10000);

start(() => {
  if (state.ready) {
    clearTimeout(slow);
    trouble = '';
  }
  render();
}, fail).catch(fail);

function fail(e) {
  clearTimeout(slow);
  trouble = `Your data could not be loaded. ${problem(e)}`;
  render();
}

// Keeps the open tab when the page is updated.
const hot = globalThis.claude?.hot;
hot?.snapshot?.(() => ({ tab }));
hot?.ready?.((saved) => {
  if (TABS[saved?.tab]) show(saved.tab);
});
