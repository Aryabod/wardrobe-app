import { $, compact, h, capital, openTab, problem, run, segments, titleOf } from '../ui.js';
import { bar, choice, fill, openForm } from '../sheets.js';
import { icon } from '../icons.js';
import { state, cleanItems, laundryItems, typedItems } from '../store.js';
import { banPair, baseOf, choicesFor, choose, hasNewClothes, isAhead, isClosest, isNewDay, isOldForecast, likelyClothes, lookAhead, lookUpWeather, lowNow, optionFor, question, reject, saveWears, savedWeather, startDay, suggest, swap, todayPlan, undoWear, unsavedWears, wearOutfit, weatherNow, wornFor } from '../stylist.js';
import { TYPES } from '../core/vocabulary.js';
import { inOrder } from '../core/outfits.js';
import { isCreased } from '../core/ironing.js';
import { localDate } from '../core/dates.js';
import { PHOTO_TIP, pickClothes, tileContent, updateTile } from './items.js';
import { openEditor } from './editor.js';
import { mirrorButton } from './looks.js';
import { outfitPicture, tickClothes } from './outfit.js';
import { questionView } from './question.js';

// From this hour there is a button for tomorrow.
const EVENING = 16;

let busy = '';
let weatherProblem = '';
let outfitProblem = '';
let saving = false;
// The outfit that was turned down last, to say which two pieces clashed.
let turnedDown = null;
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

const weatherKey = () => `${todayPlan().date} ${state.settings.city}`;
const findWeather = () => {
  const key = weatherKey();
  return work('weather', async () => {
    await lookUpWeather();
    // So going back to a city looks it up again.
    tried.delete(key);
  }, (text) => { weatherProblem = text; });
};
const outfitKey = (plan = todayPlan()) => JSON.stringify([plan.date, plan.occasion, plan.style, plan.note, plan.base, plan.looks, weatherNow(), cleanItems().map((item) => item.id)]);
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
  if (isNewDay() && once(`day ${localDate()}`)) return work('day', startDay, () => {});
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
    city && weather.typical && !busy && h('button', { className: 'text small', textContent: 'Try again', onclick: findWeather }),
    isOldForecast() && !busy && h('button', { className: 'text small', textContent: 'Update', onclick: findWeather }));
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
  const next = h('button', { onclick: () => run(next, async () => {
    const before = turnedDown;
    turnedDown = option.ids;
    await reject(option).catch((e) => { turnedDown = before; throw e; });
  }) }, 'Not this');
  const other = h('button', { className: 'text small', textContent: 'I’m wearing something else', onclick: () => tickClothes({
    title: 'What you’re wearing', note: 'Tick everything you have on.', items: likelyClothes(),
    onpicked: (ids) => save(other, () => wearOutfit({ ids, title: 'Your outfit', why: '', tip: '', own: true })),
  }) });
  const clashed = turnedDown && typedItems().filter(({ id }) => turnedDown.includes(id));
  const clash = h('button', { className: 'text small', textContent: 'Did two pieces clash?', onclick: () => tickClothes({
    title: 'Never together', note: 'Tick the two pieces you never want to see together. You can undo this in Settings.', items: clashed, count: 2,
    onpicked: (pair) => run(clash, async () => { await banPair(...pair); turnedDown = null; renderToday(); }),
  }) });
  const creased = worn ? [] : items.filter((item) => isCreased(item, plan.date));
  const base = baseOf(plan);
  const undo = h('button', { className: 'text small', textContent: 'Undo', onclick: () => save(undo, () => undoWear(option)) });
  const left = worn && !saving ? unsavedWears(option) : [];
  const again = h('button', { className: 'text small', textContent: 'Save again', onclick: () => save(again, () => saveWears(left)) });
  return h('article', { className: 'stage' },
    worn && h('div', { className: 'head' }, h('p', { className: 'worn' }, icon('check'), 'Wearing today'), option.before && undo),
    left.length > 0 && h('div', { className: 'head' }, h('p', { className: 'soft small', textContent: `Wears not saved yet: ${left.length}` }), again),
    h('h2', { textContent: option.title }),
    outfitPicture(items, (item) => (fixed ? openEditor(item.id) : openSwap(option, item))),
    !worn && h('div', { className: 'actions' }, !isAhead() && wear, next),
    creased.length > 0 && h('p', { className: 'small iron', textContent: `Iron first: ${creased.map(titleOf).join(', ')}` }),
    h('p', { className: 'soft why', textContent: option.why }),
    base && !base.suits && !worn && h('p', { className: 'soft small hint', textContent: `${titleOf(base.item)} does not really suit “${capital(plan.style)}” and “${capital(plan.occasion)}”${isAhead() ? '' : ' today'}.` }),
    !worn && (!base || base.suits) && isClosest(plan, option) && h('p', { className: 'soft small hint', textContent: `Closest match: nothing clean really suits “${capital(plan.style)}” and “${capital(plan.occasion)}”${isAhead() ? ' tomorrow' : ' today'}.` }),
    !fixed && h('p', { className: 'soft small hint', textContent: 'Tap a piece to swap only that one.' }),
    isAhead() && h('p', { className: 'soft small hint', textContent: 'This will be ready when you open the app tomorrow.' }),
    !compact() && h('div', { className: 'extra' }, !worn && !isAhead() && other, !worn && clashed?.length > 1 && clash, !isAhead() && mirrorButton(option)),
    option.tip && h('p', { className: 'tip' }, icon('today'), h('span', { textContent: option.tip })),
    option.plain && h('p', { className: 'soft small hint', textContent: `Picked without styling advice${plan.note ? ' and without your plans' : ''}. ${option.issue ? problem(option.issue) : ''}`.trim() }),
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

// What he is going to do that day, in his own words.
function openPlans(plan) {
  const text = h('input', { type: 'text', id: 'plans', maxLength: 120, autocomplete: 'off', enterKeyHint: 'done', value: plan.note ?? '', placeholder: 'Dinner, then a walk by the water' });
  openForm({
    title: isAhead() ? 'Plans for tomorrow' : 'Plans for today',
    content: [h('p', { className: 'note top', textContent: 'The outfit is picked for what you are going to do.' }),
      h('label', { className: 'field' }, h('span', { textContent: 'What are you doing?' }), h('span', { className: 'box' }, text))],
    onsave: () => choose({ note: text.value.trim().replace(/[\s<>]+/g, ' ') || null }),
  });
}

// Something that was asked for this outfit, with a button to take it back.
function wish(text, key) {
  const el = h('button', { className: 'text', ariaLabel: `Remove: ${text}`, textContent: 'Remove', onclick: () => run(el, () => choose({ [key]: null })) });
  return h('div', { className: 'wish' }, h('span', { textContent: text }), el);
}

const daySwitch = () => segments('day', 'Day', ['today', 'tomorrow'], (value) => {
  lookAhead(value === 'tomorrow');
  // Draws the title too.
  openTab('today');
}, isAhead() ? 'tomorrow' : 'today');

let shown = '';

export function renderToday() {
  const plan = todayPlan();
  const evening = isAhead() || new Date().getHours() >= EVENING;
  const base = baseOf(plan);
  // Redrawn only when something changed, so photos do not flicker and focus stays put.
  const now = JSON.stringify([compact(), state.ready, state.items, state.settings, state.daily.weather, state.daily.weatherTomorrow, evening, turnedDown, state.ready && question(), plan, busy, saving, state.adding, weatherProblem, outfitProblem]);
  if (now === shown) return;
  shown = now;
  const { occasions, styles } = state.settings;
  $('today').replaceChildren(...[
    !compact() && evening && daySwitch(),
    !compact() && state.ready && questionView(),
    weatherView(),
    h('div', { className: 'choices' },
      menu('occasion', 'Occasion', Object.keys(occasions), plan.occasion),
      menu('style', 'Style', styles, plan.style),
      h('button', { className: 'plans', ariaLabel: 'Plans', onclick: () => openPlans(plan) }, icon('plans'))),
    plan.note && wish(plan.note, 'note'),
    base && wish(`Built around: ${titleOf(base.item)}`, 'base'),
    outfitView(plan),
    state.ready && washSoon(),
    compact() && h('button', { textContent: 'Open the full app', onclick: () => { location.hash = ''; } }),
  ].filter(Boolean));
}
