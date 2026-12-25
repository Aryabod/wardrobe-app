import { $, h, label, openTab, picture, say, titleOf, updatePicture, run, twoTap } from '../ui.js';
import { bar, choice, fill, readWears, showWears, wearChoice } from '../sheets.js';
import { EXAMPLES, exampleOf, pickedExample } from '../core/examples.js';
import { state, addOwnPhoto, changeItem, cutItem, removeItem, soilItems, uncutItem, washItems, wearItem } from '../store.js';
import { WARMTH, FORMALITY, SEASONS, COLOURS, typeName } from '../core/vocabulary.js';
import { inLaundry, wearLimit } from '../core/laundry.js';
import { choose, todayPlan, wornFor } from '../stylist.js';
import { TYPE_GROUPS, wearText } from './items.js';
import { EXTRA_LOOKS, photoLink, readLook, showLook, versionFinder } from './versions.js';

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
  // Each saves only itself, so a few can be tapped quickly after each other.
  const seasons = h('fieldset', { className: 'seasons', ariaLabel: 'Seasons' }, ...SEASONS.map((season) => {
    const box = h('input', {
      type: 'checkbox',
      id: `edit-${season}`,
      onchange: async () => {
        await run(box, () => changeItem(id, (stored) => ({
          ...stored, seasons: SEASONS.filter((one) => (one === season ? box.checked : stored.seasons?.includes(one))),
        })));
        renderEditor();
      },
    });
    return h('label', {}, box, label(season));
  }));

  const wore = h('button', { id: 'edit-wore', className: 'primary', textContent: 'Wore it today', onclick: () => run(wore, () => wearItem(id)) });
  const washed = h('button', {
    textContent: 'Mark washed',
    onclick: () => run(washed, async () => { if (await washItems([id])) throw new Error('Could not be saved. Try again.'); }),
  });
  const around = h('button', {
    id: 'edit-around',
    textContent: 'Build an outfit with this',
    onclick: () => run(around, async () => {
      if (wornFor(todayPlan())) throw new Error('Today already has a worn outfit. Tap Undo there first, or pick another occasion.');
      await choose({ base: id });
      $('editor').close();
      openTab('today');
    }),
  });
  const dirty = h('button', {
    id: 'edit-dirty',
    textContent: 'Put in laundry',
    onclick: () => run(dirty, async () => { if (await soilItems([id])) throw new Error('Could not be saved. Try again.'); }),
  });
  const remove = twoTap({ className: 'danger', textContent: 'Delete item' }, 'Tap again to delete the item and its photo', async () => {
    await removeItem(find());
    // The next item can be open by now.
    if (openId === id) $('editor').close();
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
    type: 'file', accept: 'image/*', id: 'edit-own', onchange: () => addPhoto(own.files[0]),
  });
  function addPhoto(file) {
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
  }
  // Works everywhere in the sheet on a computer. A phone only offers Paste where text can be typed, so it gets a box.
  $('editor').onpaste = (event) => {
    const file = [...event.clipboardData.files].find(({ type }) => type.startsWith('image/'));
    if (!file && event.target === pasteBox) say('There is no photo to paste. Save the picture to your photos, then tap "Add my photo".');
    if (!file || item.photo || own.disabled) return;
    event.preventDefault();
    addPhoto(file);
  };
  const pasteBox = h('div', { className: 'paste', contentEditable: 'true', role: 'textbox', ariaLabel: 'Paste a photo here', oninput: () => pasteBox.replaceChildren() });
  const name = h('input', {
    type: 'text', id: 'edit-name', maxLength: 60, autocomplete: 'off', enterKeyHint: 'done', placeholder: 'None', onblur: renderEditor,
    onchange: async () => {
      // What was found belongs to the old name.
      $('editor').querySelector('.versions')?.replaceChildren();
      await run(name, () => changeItem(id, ({ link, ...stored }) => ({ ...stored, name: name.value.trim() || null })));
      renderEditor();
    },
  });
  const ownText = h('span', { textContent: 'Add my photo' });

  fill($('editor'),
    bar('editor-title', '', $('editor')),
    h('div', { id: 'edit-photo', className: 'frame' }, picture(item)),
    !item.photo && h('div', { className: 'head own' },
      h('span', { id: 'edit-caption', className: 'soft small' }), h('label', { className: 'button' }, ownText, own)),
    !item.photo && pasteBox,
    !item.photo && h('div', { id: 'edit-finder' }, h('div', { id: 'edit-link' }), versionFinder(() => ({ ...find(), name: name.value.trim() }), (version) => changeItem(id, (stored) => ({ ...stored, ...version })))),
    h('p', { id: 'edit-wears', className: 'soft label' }),
    h('div', { className: 'actions' }, wore, washed),
    h('div', { className: 'group' }, around, dirty, h('label', { className: 'row' },
      h('span', {}, 'Not here right now', h('small', { textContent: 'Lent out, stored or at the tailor' })),
      h('input', { type: 'checkbox', className: 'switch', id: 'edit-away', onchange: ({ target }) => set(target, 'away', target.checked) }))),
    h('div', { className: 'group' },
      h('label', { className: 'row name' }, h('span', { textContent: 'Name' }), name),
      pick('type', { title: 'Type', groups: TYPE_GROUPS, text: (type) => label(typeName(type)) }),
      h('div', { id: 'edit-kinds' }),
      pick('colour', { title: 'Colour', groups: [{ values: Object.keys(COLOURS) }], swatch: (colour) => COLOURS[colour] }),
      ...Object.entries(EXTRA_LOOKS).map(([key, props]) => pick(key, { ...props, onchange: (el) => set(el, key, readLook(el.value)) })),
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
  // Closing takes the focus from the name field, which draws it once more.
  if (!openId || !$('editor').open) return;
  const item = find();
  if (!item) return $('editor').close();
  // Its own photo has just been added. A name that is being typed is finished first.
  if (item.photo && $('edit-own') && document.activeElement !== $('edit-name')) return openEditor(openId);
  $('editor-title').textContent = titleOf(item);
  $('edit-wears').textContent = [wearText(item), item.totalWears && `${item.totalWears} in total`].filter(Boolean).join(', ');
  $('edit-wore').disabled = !item.type;
  const usable = Boolean(item.type) && !item.away && !inLaundry(item, state.settings.limits);
  $('edit-around').hidden = !usable;
  $('edit-dirty').hidden = !usable || wearLimit(item, state.settings.limits) === null;
  const show = (id, prop, value) => { if (!$(id).matches(':disabled')) $(id)[prop] = value; };
  for (const key of ['type', 'colour', 'warmth', 'formality']) show(`edit-${key}`, 'value', item[key] ?? '');
  for (const key of Object.keys(EXTRA_LOOKS)) show(`edit-${key}`, 'value', showLook(item[key]));
  // The kinds there are depend on the type. The styles use them: a puffer is not elegant, a long coat is.
  const kinds = (EXAMPLES[item.type] ?? []).filter(Boolean);
  if ($('edit-kinds').dataset.type !== String(item.type)) {
    $('edit-kinds').dataset.type = String(item.type);
    $('edit-kinds').replaceChildren(...(kinds.length > 1 ? [pick('example', { title: 'Looks like', groups: [{ values: kinds }] })] : []));
  }
  if ($('edit-example')) show('edit-example', 'value', pickedExample(item));
  if (document.activeElement !== $('edit-name')) show('edit-name', 'value', item.name ?? '');
  if ($('edit-finder')) {
    $('edit-finder').hidden = !item.name;
    $('edit-link').replaceChildren(...(item.link ? [photoLink(item.link)] : []));
  }
  for (const season of SEASONS) show(`edit-${season}`, 'checked', item.seasons.includes(season));
  show('edit-ironing', 'checked', item.needsIroning);
  show('edit-away', 'checked', item.away === true);
  if ($('edit-cut')) show('edit-cut', 'checked', Boolean(item.cut));
  updatePicture($('edit-photo'), item);
  if ($('edit-caption')) $('edit-caption').textContent = exampleOf(item) ? 'Example photo' : 'No photo yet';
  show('edit-wearLimit', 'value', showWears(item.wearLimit));
}

export function setupEditor() {
  // On a busy phone this can come after the next item was opened.
  $('editor').addEventListener('close', () => { if (!$('editor').open) openId = null; });
}
