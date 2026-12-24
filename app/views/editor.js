import { $, h, label, picture, updatePicture, run, twoTap } from '../ui.js';
import { bar, choice, fill, readWears, showWears, wearChoice } from '../sheets.js';
import { exampleOf } from '../core/examples.js';
import { state, addOwnPhoto, changeItem, cutItem, removeItem, uncutItem, washItems, wearItem } from '../store.js';
import { WARMTH, FORMALITY, SEASONS, COLOURS, itemName, typeName } from '../core/vocabulary.js';
import { wearLimit } from '../core/laundry.js';
import { TYPE_GROUPS, wearText } from './items.js';

let openId = null;
const find = () => state.items.find((item) => item.id === openId);
const usualLimit = () => (find()?.type ? wearLimit({ type: find().type }, state.settings.limits) : null);

async function set(control, key, value) {
  const id = openId;
  await run(control, () => changeItem(id, (item) => {
    const next = { ...item, [key]: value };
    if (value === undefined) delete next[key];
    return next;
  }));
  // If saving failed, this puts the stored value back.
  renderEditor();
}

const pick = (key, props) => choice({ id: `edit-${key}`, onchange: (el) => set(el, key, el.value), ...props });

export function openEditor(id) {
  openId = id;
  const item = find();
  if (!item) return;
  const seasonBoxes = SEASONS.map((season) => h('input', {
    type: 'checkbox', id: `edit-${season}`, value: season,
  }));
  const seasons = h('fieldset', {
    className: 'seasons',
    ariaLabel: 'Seasons',
    onchange: () => set(seasons, 'seasons', seasonBoxes.filter((box) => box.checked).map((box) => box.value)),
  }, ...seasonBoxes.map((box) => h('label', {}, box, label(box.value))));

  const wore = h('button', { id: 'edit-wore', className: 'primary', textContent: 'Wore it today', onclick: () => run(wore, () => wearItem(id)) });
  const washed = h('button', {
    textContent: 'Mark washed',
    onclick: () => run(washed, async () => { if (await washItems([id])) throw new Error('Could not be saved. Try again.'); }),
  });
  const remove = twoTap({ className: 'danger', textContent: 'Delete item' }, 'Tap again to delete the item and its photo', async () => {
    await removeItem(find());
    $('editor').close();
  });
  const cut = h('input', {
    type: 'checkbox',
    className: 'switch',
    id: 'edit-cut',
    onchange: async () => {
      const on = cut.checked;
      await run(cut, async () => {
        if (!on) await uncutItem(find());
        else if (!await cutItem(find())) throw new Error('No clear piece was found in this photo.');
      });
      renderEditor();
    },
  });

  const own = h('input', {
    type: 'file',
    accept: 'image/*',
    id: 'edit-own',
    onchange: () => {
      const [file] = own.files;
      if (!file) return;
      ownText.textContent = 'Adding your photo…';
      run(own, async () => {
        try {
          const saved = await addOwnPhoto(id, file);
          // The photo is safe already. Without a cut-out it is shown as it is.
          await cutItem(saved);
        } finally {
          own.value = '';
          ownText.textContent = 'Add my photo';
        }
      });
    },
  });
  const ownText = h('span', { textContent: 'Add my photo' });

  fill($('editor'),
    bar('editor-title', '', $('editor')),
    h('div', { id: 'edit-photo', className: 'frame' }, picture(item)),
    !item.photo && h('div', { className: 'head own' },
      h('span', { id: 'edit-example', className: 'soft small' }), h('label', { className: 'button' }, ownText, own)),
    h('p', { id: 'edit-wears', className: 'soft label' }),
    h('div', { className: 'actions' }, wore, washed),
    h('div', { className: 'group' },
      pick('type', { title: 'Type', groups: TYPE_GROUPS, text: (type) => label(typeName(type)) }),
      pick('colour', { title: 'Colour', groups: [{ values: Object.keys(COLOURS) }], swatch: (colour) => COLOURS[colour] }),
      pick('warmth', { title: 'Warmth', groups: [{ values: WARMTH }] }),
      pick('formality', { title: 'Formality', groups: [{ values: FORMALITY }] }),
      wearChoice({
        id: 'edit-wearLimit',
        title: 'Wash after',
        usual: usualLimit,
        onchange: (el) => set(el, 'wearLimit', readWears(el.value)),
      }),
      h('label', { className: 'row' }, h('span', { textContent: 'Needs ironing' }), h('input', {
        type: 'checkbox', className: 'switch', id: 'edit-ironing', onchange: ({ target }) => set(target, 'needsIroning', target.checked),
      })),
      item.photo && h('label', { className: 'row' }, h('span', { textContent: 'Cut out from photo' }), cut)),
    h('p', { className: 'label', textContent: 'Seasons (pick none for all year)' }),
    seasons,
    h('div', { className: 'group' }, remove),
  );
  renderEditor();
}

// Shows what is stored, except in a field that is still saving.
export function renderEditor() {
  if (!openId) return;
  const item = find();
  if (!item) return $('editor').close();
  // Its own photo has just been added.
  if (item.photo && $('edit-own')) return openEditor(openId);
  $('editor-title').textContent = label(itemName(item));
  $('edit-wears').textContent = [wearText(item), item.totalWears && `${item.totalWears} in total`].filter(Boolean).join(', ');
  $('edit-wore').disabled = !item.type;
  const show = (id, prop, value) => { if (!$(id).matches(':disabled')) $(id)[prop] = value; };
  for (const key of ['type', 'colour', 'warmth', 'formality']) show(`edit-${key}`, 'value', item[key] ?? '');
  for (const season of SEASONS) show(`edit-${season}`, 'checked', item.seasons.includes(season));
  show('edit-ironing', 'checked', item.needsIroning);
  if ($('edit-cut')) show('edit-cut', 'checked', Boolean(item.cut));
  updatePicture($('edit-photo'), item);
  if ($('edit-example')) $('edit-example').textContent = exampleOf(item) ? 'Example photo' : 'No photo yet';
  show('edit-wearLimit', 'value', showWears(item.wearLimit));
}

export function setupEditor() {
  // On a busy phone this can come after the next item was opened.
  $('editor').addEventListener('close', () => { if (!$('editor').open) openId = null; });
}
