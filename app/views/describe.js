import { $, each, h, label, picture, problem, updatePicture } from '../ui.js';
import { choice, openForm } from '../sheets.js';
import { addDescribed, setAdding, typedItems } from '../store.js';
import { readDescription } from '../stylist.js';
import { similarItems } from '../core/buying.js';
import { EXAMPLES } from '../core/examples.js';
import { COLOURS, itemName, typeName } from '../core/vocabulary.js';
import { TYPE_GROUPS } from './items.js';

const LONGEST = 3000;
// Kept until the clothes are added, so closing the sheet by accident loses nothing.
let draft = '';

export function describeClothes() {
  const text = h('textarea', {
    id: 'describe-text',
    rows: 8,
    maxLength: LONGEST,
    value: draft,
    placeholder: 'Black puffer jacket\n2 white t-shirts\nBlue jeans',
    oninput: () => { draft = text.value; },
  });
  const status = h('p', { className: 'note', role: 'status' });
  const hint = 'One piece or a whole list. Say the colour of each one.';
  status.textContent = hint;
  let found;
  openForm({
    title: 'Describe clothes',
    saveText: 'Next',
    content: [
      h('label', { className: 'field' }, h('span', { textContent: 'What do you have?' }), h('span', { className: 'box' }, text)),
      status,
    ],
    onsave: async () => {
      if (!draft.trim()) throw new Error('Describe at least one piece.');
      status.textContent = 'Sorting your clothes. A long list can take a minute.';
      try {
        found = await readDescription(draft.trim());
      } finally {
        status.textContent = hint;
      }
    },
    onsaved: () => checkPieces(found),
  });
}

function pieceCard(piece, onremove) {
  const name = h('b');
  const note = h('small');
  const looks = h('div');
  const update = () => {
    name.textContent = label(itemName(piece));
    note.textContent = !piece.colour ? 'Which colour is it?' : piece.owned ? 'You may have this one already' : piece.text;
    note.classList.toggle('ask', !piece.colour || piece.owned);
    updatePicture(head, piece);
  };
  const pick = (key, props) => {
    const el = choice({ ...props, onchange: () => { piece[key] = el.value; piece.owned = similarItems(piece, typedItems()).length > 0; if (key === 'type') showLooks(); update(); } });
    el.value = piece[key];
    return el;
  };
  function showLooks() {
    const names = EXAMPLES[piece.type] ?? [];
    if (!names.includes(piece.example)) piece.example = names[0] ?? null;
    looks.replaceChildren(...(names.filter(Boolean).length > 1 ? [pick('example', { title: 'Looks like', groups: [{ values: names }] })] : []));
  }
  const fields = h('div', { hidden: Boolean(piece.colour) },
    pick('type', { title: 'Type', groups: TYPE_GROUPS, text: (type) => label(typeName(type)) }),
    pick('colour', { title: 'Colour', groups: [{ values: Object.keys(COLOURS) }], swatch: (colour) => COLOURS[colour] }),
    looks);
  const head = h('button', {
    type: 'button',
    className: 'row thumb',
    ariaExpanded: String(!fields.hidden),
    onclick: () => {
      fields.hidden = !fields.hidden;
      head.ariaExpanded = String(!fields.hidden);
    },
  }, picture(piece), h('span', {}, name, note));
  const el = h('div', { className: 'group piece-card' },
    h('div', { className: 'head' }, head, h('button', {
      type: 'button',
      className: 'text',
      textContent: 'Remove',
      onclick: () => { el.remove(); onremove(); },
    })),
    fields);
  showLooks();
  update();
  return el;
}

function checkPieces({ pieces, skipped }) {
  let left = pieces.map((piece) => ({ ...piece, id: crypto.randomUUID() }));
  const count = h('p', { className: 'note', role: 'status' });
  const showCount = () => { count.textContent = `${left.length} ${left.length === 1 ? 'piece' : 'pieces'} to add. Tap one to change it.`; };
  const cards = new Map(left.map((piece) => [piece.id, pieceCard(piece, () => {
    left = left.filter((other) => other !== piece);
    showCount();
  })]));
  showCount();
  openForm({
    title: 'Check your clothes',
    saveText: 'Add',
    content: [
      count,
      ...cards.values(),
      skipped.length > 0 && h('p', { className: 'note', textContent: `Left out: ${skipped.join(', ')}.` }),
    ],
    onsave: async () => {
      if (!left.length) throw new Error('There is nothing left to add.');
      const unclear = left.find((piece) => !piece.colour);
      if (unclear) {
        cards.get(unclear.id).scrollIntoView({ block: 'center' });
        throw new Error(`Choose a colour for: ${unclear.text || label(itemName(unclear))}.`);
      }
      setAdding(true);
      try {
        const all = left.length;
        const { failed } = await each(left, (i, n) => { count.textContent = `Adding ${i} of ${n}…`; }, async (piece) => {
          await addDescribed(piece);
          cards.get(piece.id).remove();
        });
        left = failed.map(({ entry }) => entry);
        showCount();
        if (failed.length) throw new Error(`${failed.length} of ${all} could not be added. ${problem(failed[0].error)}`);
        draft = '';
      } finally {
        setAdding(false);
      }
    },
  });
  $('form').scrollTop = 0;
}
