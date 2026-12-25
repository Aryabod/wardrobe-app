import { $, h, capital, picture, problem, run, titleOf } from '../ui.js';
import { bar, choice, fill } from '../sheets.js';
import { icon } from '../icons.js';
import { state, cleanItems, laundryItems, typedItems } from '../store.js';
import { choicesFor, choose, hasNewClothes, isClosest, lookUpWeather, lowNow, optionFor, reject, saveWears, savedWeather, suggest, swap, todayPlan, undoWear, unsavedWears, wearOutfit, weatherNow, wornFor } from '../stylist.js';
import { TYPES } from '../core/vocabulary.js';
import { isCutOut } from '../core/examples.js';
import { inOrder, layOut } from '../core/outfits.js';
import { localDate } from '../core/dates.js';
import { PHOTO_TIP, pickClothes, tileContent, updateTile } from './items.js';
import { openEditor } from './editor.js';

export const compact = () => location.hash === '#widget';
const openTab = (name) => {
  // The compact view only has today's outfit.
  if (compact()) location.hash = '';
  document.querySelector(`nav [data-tab=${name}]`).click();
};

let busy = '';
let weatherProblem = '';
let outfitProblem = '';
let saving = false;
// Each lookup runs by itself once. After a failure it waits for a tap.
const tried = new Set();
const once = (key) => !tried.has(key) && Boolean(tried.add(key));

async function work(name, action, onProblem) {
  busy = name;
  onProblem('');
  renderToday();
  try {
    await action();
  } catch (e) {
    onProblem(problem(e));
  }
  busy = '';
  renderToday();
  prepare();
}

const weatherKey = () => `${localDate()} ${state.settings.city}`;
const findWeather = () => {
  const key = weatherKey();
  return work('weather', async () => {
    await lookUpWeather();
    // So going back to a city looks it up again.
    tried.delete(key);
  }, (text) => { weatherProblem = text; });
};
const outfitKey = (plan = todayPlan()) => JSON.stringify([plan.date, plan.occasion, plan.style, plan.looks, weatherNow(), cleanItems().map((item) => item.id)]);
const needsOutfit = (plan) => !wornFor(plan) && (!optionFor(plan) || hasNewClothes(plan));
const findOutfit = () => {
  const key = outfitKey();
  return work('outfit', async () => {
    await suggest();
    // "Not this" can come back to the same choices later. If an outfit is still needed, asking again would go on forever.
    if (!needsOutfit(todayPlan())) tried.delete(key);
  }, (text) => { outfitProblem = text; });
};

// Fills in what today still misses: first the weather, then an outfit for it.
export function prepare() {
  // Of two open devices, only the one in use asks.
  if (!state.ready || document.hidden || busy || $('today').hidden) return;
  const { city } = state.settings;
  if (city && !savedWeather() && once(weatherKey())) return findWeather();
  if (!typedItems().length || state.adding) return;
  const plan = todayPlan();
  if (needsOutfit(plan) && once(outfitKey(plan))) findOutfit();
}

function weatherView() {
  const weather = weatherNow();
  const { city } = state.settings;
  const line = busy === 'weather' ? 'Checking the forecast…'
    : !city ? 'Set your city to see the forecast'
    : weather.typical ? weatherProblem || 'No forecast yet' : weather.summary;
  const details = weather.typical
    ? city && (busy === 'weather' ? city : `Outfits assume ${weather.minC} to ${weather.maxC}°`)
    : `Low ${weather.minC}°, rain ${Math.round(weather.rainChance)}%, ${city}`;
  return h('div', { className: 'weather' },
    icon(weather.sky),
    // The usual temperatures only help pick outfits. Shown here they would look like a forecast.
    !weather.typical && h('strong', { textContent: `${weather.maxC}°` }),
    h('div', {}, h('p', { textContent: line }), details && h('p', { className: 'soft', textContent: details })),
    !weather.typical && weather.source && h('a', { className: 'small', href: weather.source, target: '_blank', rel: 'noopener', textContent: 'Source' }),
    !city && h('button', { className: 'text small', textContent: 'Set city', onclick: () => $('settings').showModal() }),
    city && weather.typical && !busy && h('button', { className: 'text small', textContent: 'Try again', onclick: findWeather }));
}

// Lays the pieces out as an outfit when all of them are cut out, and as a grid of photos otherwise.
function outfitPicture(items, onpick) {
  const pieces = items.map((item) => h('button', { className: 'piece', ariaLabel: titleOf(item), onclick: () => onpick(item) }, picture(item)));
  if (items.every(isCutOut)) {
    layOut(items).forEach((spot, i) => {
      ['left', 'top', 'width', 'height'].forEach((side, n) => { pieces[i].style[side] = `${spot[n]}%`; });
    });
    return h('div', { className: 'lay' }, ...pieces);
  }
  const rest = items.length - 2;
  const small = rest % 3 === 0 || rest > 4 ? 2 : 3;
  pieces.forEach((el, i) => {
    const span = i < 2 ? (items.length === 1 ? 6 : 3) : rest === 1 ? 6 : small;
    el.style.setProperty('--span', span);
    if (span === 6 && items.length > 1) el.style.setProperty('--shape', '2');
  });
  return h('div', { className: 'collage' }, ...pieces);
}

function openSwap(option, piece) {
  const sheet = $('picker');
  const old = piece.name || titleOf(piece).toLowerCase();
  const [good, rest] = choicesFor(option, piece).map((items) => items.map((item) => {
    const el = h('button', { type: 'button', className: 'tile', onclick: () => run(el, async () => {
      await swap(option, piece, item, { title: 'Your mix', why: `${titleOf(item)} instead of the ${old}.`, tip: '' });
      sheet.close();
    }) }, ...tileContent(item));
    updateTile(el, item);
    return el;
  }));
  fill(sheet, bar('picker-title', `Swap ${old}`, sheet), h('div', { className: 'swaps' },
    good.length > 0 && h('div', { className: 'grid' }, ...good),
    rest.length > 0 && h('p', { className: 'label', textContent: 'Less suitable today' }),
    rest.length > 0 && h('div', { className: 'grid' }, ...rest),
    !good.length && !rest.length && h('p', { className: 'empty soft', textContent: 'Nothing else that is clean fits this outfit.' })));
  sheet.scrollTop = 0;
}

// Keeps quiet about unsaved wears while they are still being saved.
async function save(control, action) {
  saving = true;
  await run(control, action);
  saving = false;
  renderToday();
}

function outfitCard(plan, option, worn) {
  const items = inOrder(option.ids.map((id) => state.items.find((item) => item.id === id)).filter((item) => TYPES[item?.type]));
  const fixed = worn || compact();
  const wear = h('button', { className: 'primary', onclick: () => save(wear, () => wearOutfit(option)) }, 'Wear this');
  const next = h('button', { onclick: () => run(next, () => reject(option)) }, 'Not this');
  const undo = h('button', { className: 'text small', textContent: 'Undo', onclick: () => save(undo, () => undoWear(option)) });
  const left = worn && !saving ? unsavedWears(option) : [];
  const again = h('button', { className: 'text small', textContent: 'Save again', onclick: () => save(again, () => saveWears(left)) });
  return h('article', { className: 'stage' },
    worn && h('div', { className: 'head' }, h('p', { className: 'worn' }, icon('check'), 'Wearing today'), option.before && undo),
    left.length > 0 && h('div', { className: 'head' }, h('p', { className: 'soft small', textContent: `Wears not saved yet: ${left.length}` }), again),
    h('h2', { textContent: option.title }),
    outfitPicture(items, (item) => (fixed ? openEditor(item.id) : openSwap(option, item))),
    !worn && h('div', { className: 'actions' }, wear, next),
    h('p', { className: 'soft why', textContent: option.why }),
    !worn && isClosest(plan, option) && h('p', { className: 'soft small hint', textContent: `Closest match: nothing clean really suits “${capital(plan.style)}” and “${capital(plan.occasion)}” today.` }),
    !fixed && h('p', { className: 'soft small hint', textContent: 'Tap a piece to swap only that one.' }),
    option.tip && h('p', { className: 'tip' }, icon('today'), h('span', { textContent: option.tip })),
    option.plain && h('p', { className: 'soft small hint', textContent: `Picked without styling advice. ${option.issue ? problem(option.issue) : ''}`.trim() }),
    option.plain && !fixed && !busy && h('button', { className: 'text small', textContent: 'Ask again', onclick: findOutfit }));
}

const NAMES = { top: ['top', 'tops'], bottom: ['pair of trousers', 'trousers'] };

// One line for each kind that runs out, for all its occasions together.
function washSoon() {
  const lines = new Map();
  for (const { kind, occasion, left } of lowNow()) {
    const start = left ? `${left} clean ${NAMES[kind][0]} left` : `No clean ${NAMES[kind][1]} left`;
    lines.set(start, [...(lines.get(start) ?? []), occasion]);
  }
  return lines.size > 0 && h('aside', { className: 'band' },
    h('h2', { textContent: 'Wash soon' }),
    ...[...lines].map(([start, names]) => h('p', { textContent: `${start} for ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` })),
    h('button', { className: 'text', textContent: 'See laundry', onclick: () => openTab('care') }));
}

const notice = (title, text, button) => h('div', { className: 'stage empty' }, icon('items'),
  h('h2', { textContent: title }), h('p', { textContent: text }), button);

function outfitView(plan) {
  if (!state.ready) return h('div', { className: 'stage' }, h('div', { className: 'wait' }, h('i'), h('i')));
  const worn = wornFor(plan);
  const option = worn ?? optionFor(plan);
  if (option && (worn || busy !== 'outfit')) return outfitCard(plan, option, Boolean(worn));
  if (state.adding) return notice('Adding your clothes', 'Your outfit is picked when they are all here.');
  if (!typedItems().length) {
    return notice('Start with your clothes', `Add a photo of each item, or describe them. ${PHOTO_TIP}`,
      h('button', { className: 'primary', textContent: 'Add clothes', onclick: () => { openTab('items'); pickClothes(); } }));
  }
  if (busy) {
    return h('div', { className: 'stage' }, h('h2', { textContent: 'Picking your outfit' }),
      h('div', { className: 'wait' }, h('i'), h('i')), h('p', { className: 'soft', textContent: 'This takes a few seconds.' }));
  }
  if (outfitProblem) {
    return notice('No outfit yet', outfitProblem, h('button', { className: 'primary', textContent: 'Try again', onclick: findOutfit }));
  }
  return laundryItems().length
    ? notice('No complete outfit', 'You need at least a clean top and bottom. Wash something, or wear a piece again.',
      h('button', { className: 'primary', textContent: 'See laundry', onclick: () => openTab('care') }))
    : notice('No complete outfit', 'You need at least a top and a bottom. Add more clothes.');
}

function menu(key, title, values, current) {
  const el = choice({
    title,
    className: 'menu',
    groups: [{ values }],
    text: capital,
    onchange: async () => {
      await run(el, () => choose({ [key]: el.value }));
      // If saving failed, this puts the stored choice back.
      el.value = todayPlan()[key];
    },
  });
  el.value = current;
  return el;
}

let shown = '';

export function renderToday() {
  const plan = todayPlan();
  // Redrawn only when something changed, so photos do not flicker and focus stays put.
  const now = JSON.stringify([compact(), state.ready, state.items, state.settings, state.daily.weather, plan, busy, saving, state.adding, weatherProblem, outfitProblem]);
  if (now === shown) return;
  shown = now;
  const { occasions, styles } = state.settings;
  $('today').replaceChildren(...[
    weatherView(),
    h('div', { className: 'choices' },
      menu('occasion', 'Occasion', Object.keys(occasions), plan.occasion),
      menu('style', 'Style', styles, plan.style)),
    outfitView(plan),
    state.ready && washSoon(),
    compact() && h('button', { textContent: 'Open the full app', onclick: () => { location.hash = ''; } }),
  ].filter(Boolean));
}
