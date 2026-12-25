import { $, h, capital, euro, label, problem, run, titleOf, twoTap } from '../ui.js';
import { bar, choice, openForm, readWears, showWears, textField, wearChoice } from '../sheets.js';
import { state, changeSetting, typedItems } from '../store.js';
import { bannedPairs } from '../core/outfits.js';
import { allowPair, choose, todayPlan } from '../stylist.js';
import { saveBackup, loadBackup } from '../backup.js';
import { TYPES, FORMALITY, typeName } from '../core/vocabulary.js';
import { TYPE_GROUPS } from './items.js';

async function save(control, key, edit) {
  await run(control, () => changeSetting(key, edit));
  // If saving failed, this puts the stored value back.
  renderSettings();
}

const section = (title, note, ...content) => h('div', {},
  h('p', { className: 'label', textContent: title }), ...content, h('p', { className: 'note', textContent: note }));

// Rows that open a form to change or remove them, and one to add another.
function editableList({ title, hint, rows, addText, open }) {
  const list = h('ul');
  const render = () => list.replaceChildren(...rows().map(([key, detail]) => h('li', {},
    h('button', { className: 'row more', onclick: () => open(key) },
      h('span', {}, capital(key), detail && h('small', { textContent: detail }))))));
  const add = h('button', { textContent: addText, onclick: () => open(null) });
  return { el: section(title, hint, h('div', { className: 'group' }, list, add)), render };
}

// Reads a name, and refuses one that another entry already has.
function readName(input, others) {
  const name = input.value.trim().toLowerCase();
  if (!name) throw new Error('Enter a name.');
  if (others.includes(name)) throw new Error(`${capital(name)} already exists.`);
  return name;
}

// beside is a second field in the same row: iOS scrolls the title bar away for a field further down.
function openNamed({ kind, key, all, beside, content = [], onsave, onremove }) {
  const { el, input } = textField('Name', { id: 'form-name', value: key ? capital(key) : '', autocapitalize: 'words' });
  openForm({
    title: key ? `Edit ${kind}` : `New ${kind}`,
    content: [h('div', { className: 'pair' }, el, beside), ...content],
    onsave: async () => {
      const name = readName(input, all.filter((other) => other !== key));
      const chosen = key && todayPlan()[kind] === key;
      await onsave(name);
      // Today stays on it under its new name.
      if (chosen && name !== key) await choose({ [kind]: name });
    },
    removeText: `Remove ${kind}`,
    // Outfits need at least one of each to work with.
    onremove: key && all.length > 1 ? onremove : null,
  });
}

function levelText(levels) {
  const from = FORMALITY.indexOf(levels[0]);
  const inARow = levels.every((level, i) => FORMALITY[from + i] === level);
  return inARow && levels.length > 1
    ? `${label(levels[0])} to ${label(levels.at(-1)).toLowerCase()}`
    : levels.map(label).join(', ');
}

function occasions() {
  const open = (key) => {
    const chosen = state.settings.occasions[key] ?? [];
    const boxes = FORMALITY.map((level) => h('input', { type: 'checkbox', className: 'tick', value: level, checked: chosen.includes(level) }));
    openNamed({
      kind: 'occasion',
      key,
      all: Object.keys(state.settings.occasions),
      content: [
        h('p', { className: 'label', textContent: 'Clothes that suit it' }),
        h('div', { className: 'group' }, ...boxes.map((box) => h('label', { className: 'row' }, h('span', { textContent: label(box.value) }), box))),
      ],
      onsave: (name) => {
        const levels = boxes.filter((box) => box.checked).map((box) => box.value);
        if (!levels.length) throw new Error('Pick at least one kind of clothes.');
        return changeSetting('occasions', (all) => {
          const entries = Object.entries(all).map((entry) => (entry[0] === key ? [name, levels] : entry));
          return Object.fromEntries(key ? entries : [...entries, [name, levels]]);
        });
      },
      onremove: () => changeSetting('occasions', ({ [key]: _, ...rest }) => rest),
    });
  };
  return editableList({
    title: 'Occasions',
    hint: 'What you dress for, and how smart that is.',
    rows: () => Object.entries(state.settings.occasions).map(([key, levels]) => [key, levelText(levels)]),
    addText: 'Add occasion',
    open,
  });
}

function styles() {
  return editableList({
    title: 'Styles',
    hint: 'The looks you can pick from for an outfit.',
    rows: () => state.settings.styles.map((style) => [style]),
    addText: 'Add style',
    open: (key) => openNamed({
      kind: 'style',
      key,
      all: state.settings.styles,
      onsave: (name) => changeSetting('styles', (all) => (key ? all.map((style) => (style === key ? name : style)) : [...all, name])),
      onremove: () => changeSetting('styles', (all) => all.filter((style) => style !== key)),
    }),
  });
}

function budgets() {
  const open = (key) => {
    const { budgets: tiers } = state.settings;
    const max = textField('Most per item', {
      id: 'form-max', inputMode: 'decimal', value: tiers.find((tier) => tier.name === key)?.max ?? '',
    }, '€');
    openNamed({
      kind: 'budget',
      key,
      all: tiers.map((tier) => tier.name),
      beside: max.el,
      onsave: (name) => {
        const price = /^\d+([.,]\d\d?)?$/.test(max.input.value.trim()) ? Number(max.input.value.replace(',', '.')) : 0;
        if (!price) throw new Error('Enter a price such as 80 or 29,99.');
        return changeSetting('budgets', (all) => [...all.filter((tier) => tier.name !== key), { name, max: price }].sort((a, b) => a.max - b.max));
      },
      onremove: () => changeSetting('budgets', (all) => all.filter((tier) => tier.name !== key)),
    });
  };
  return editableList({
    title: 'Budgets',
    hint: 'Used for the ideas in Shop.',
    rows: () => state.settings.budgets.map((tier) => [tier.name, `Up to ${euro(tier.max)}`]),
    addText: 'Add budget',
    open,
  });
}

function warmth() {
  const text = (value) => (Number(value) ? `Dress me ${Math.abs(value)}° ${value > 0 ? 'warmer' : 'cooler'}` : 'Like most people');
  const el = choice({
    id: 'feels-cold',
    title: 'How warm',
    groups: [{ values: ['3', '2', '1', '0', '-1', '-2', '-3'] }],
    text,
    onchange: () => save(el, 'feelsCold', () => Number(el.value)),
  });
  return {
    el: section('Warmth', 'Changes by itself when you say twice in a row that you were too cold or too warm.', h('div', { className: 'group' }, el)),
    render: () => { if (!el.disabled) el.value = String(state.settings.feelsCold); },
  };
}

function never() {
  const list = h('ul');
  const el = section('Never together', 'Pairs you do not want to see in one outfit.', h('div', { className: 'group' }, list));
  return {
    el,
    render: () => {
      const pairs = bannedPairs(typedItems());
      el.hidden = !pairs.length;
      // Drawn again only when a pair changed, or the first of two taps would be lost.
      const now = JSON.stringify(pairs.map((pair) => pair.map((item) => [item.id, titleOf(item)])));
      if (list.dataset.now === now) return;
      list.dataset.now = now;
      list.replaceChildren(...pairs.map((pair) => h('li', { className: 'row' }, h('span', { textContent: pair.map(titleOf).join(' + ') }),
        twoTap({ className: 'text danger', textContent: 'Remove' }, 'Tap again', () => allowPair(pair)))));
    },
  };
}

function limits() {
  const usual = (type) => TYPES[type].limit;
  const groups = TYPE_GROUPS
    .map(({ title, values }) => ({ title, types: values.filter((type) => usual(type) !== null) }))
    .filter((group) => group.types.length)
    .map(({ title, types }) => ({
      title,
      rows: types.map((type) => wearChoice({
        id: `limit-${type}`,
        title: label(typeName(type)),
        usual: () => usual(type),
        onchange: (el) => save(el, 'limits', ({ [type]: _, ...rest }) => {
          const limit = readWears(el.value);
          return limit === undefined ? rest : { ...rest, [type]: limit };
        }),
      })),
    }));
  const body = h('div', { hidden: true }, ...groups.flatMap(({ title, rows }) => [
    h('p', { className: 'label', textContent: title }), h('div', { className: 'group' }, ...rows),
  ]));
  const toggle = h('button', {
    className: 'row picks',
    ariaExpanded: 'false',
    onclick: () => {
      body.hidden = !body.hidden;
      toggle.ariaExpanded = String(!body.hidden);
    },
  }, h('span', { textContent: 'Change by type' }));
  return {
    el: h('div', {}, section('Wears before washing', 'Shoes, coats and accessories are never washed. You can also set this for a single item.',
      h('div', { className: 'group' }, toggle)), body),
    render: () => {
      for (const el of groups.flatMap((group) => group.rows)) {
        if (!el.disabled) el.value = showWears(state.settings.limits[el.id.slice('limit-'.length)]);
      }
    },
  };
}

function backup() {
  const status = h('p', { className: 'note', role: 'status', textContent: 'One file with all items, photos, wears and settings. Loading it adds what is missing here and keeps the settings you already changed.' });
  // What went wrong stays here, in place of the progress.
  const work = (control, action) => run(control, () => action().catch((e) => { status.textContent = problem(e); }));
  const saving = h('button', {
    textContent: 'Save a backup',
    onclick: () => work(saving, async () => {
      const missing = await saveBackup((i, n) => { status.textContent = `Reading photo ${i} of ${n}…`; });
      status.textContent = missing ? `Saved, but photos are missing: ${missing}. Try again for a complete backup.` : 'Backup saved.';
    }),
  });
  const file = h('input', {
    type: 'file',
    id: 'load-backup',
    accept: '.json,application/json',
    onchange: () => {
      const [picked] = file.files;
      if (!picked) return;
      work(file, async () => {
        file.value = '';
        const { added, failed, missing, error } = await loadBackup(picked, (i, n) => { status.textContent = `Adding ${i} of ${n}. Keep this page open.`; });
        status.textContent = [
          failed ? `${added} added, ${failed} failed. ${problem(error)} Loading the same file again adds only the rest.` : `Backup loaded, ${added} added.`,
          missing.length && `Photos missing in this file: ${missing.join(', ')}.`,
        ].filter(Boolean).join(' ');
      });
    },
  });
  return h('div', {}, h('p', { className: 'label', textContent: 'Backup' }),
    h('div', { className: 'group' }, saving, h('label', { className: 'button' }, 'Load a backup', file)), status);
}

let sections = [];

export function renderSettings() {
  if (document.activeElement !== $('city') && !$('city').disabled) $('city').value = state.settings.city;
  for (const part of sections) part.render();
}

export function setupSettings() {
  const { el, input: city } = textField('City, for the weather', {
    id: 'city',
    maxLength: 80,
    placeholder: 'Your city',
    autocapitalize: 'words',
    onchange: () => save(city, 'city', () => city.value.trim()),
    onkeydown: ({ key }) => { if (key === 'Enter') city.blur(); },
  });
  sections = [occasions(), styles(), warmth(), never(), budgets(), limits()];
  $('settings').append(
    bar('settings-title', 'Settings', $('settings')),
    el,
    ...sections.map((part) => part.el),
    backup(),
  );
}
