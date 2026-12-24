import { $, h, label, liftMessage, problem, run, twoTap } from './ui.js';
import { icon } from './icons.js';

// Lets a sheet close by tapping beside it or pulling its title bar down.
export function setupSheet(sheet) {
  let from = null;
  sheet.addEventListener('click', (event) => {
    const { top, bottom, left, right } = sheet.getBoundingClientRect();
    const beside = event.clientY < top || event.clientY > bottom || event.clientX < left || event.clientX > right;
    // Keyboard clicks have no position.
    if (event.target === sheet && event.detail && beside) sheet.close();
  });
  sheet.addEventListener('touchstart', ({ target, touches }) => {
    from = target.closest('.bar') && !target.closest('button') ? touches[0].clientY : null;
  }, { passive: true });
  sheet.addEventListener('touchmove', (event) => {
    if (from === null) return;
    event.preventDefault();
    sheet.style.translate = `0 ${Math.max(0, event.touches[0].clientY - from)}px`;
  }, { passive: false });
  const release = (moved) => {
    from = null;
    sheet.style.translate = '';
    if (moved > 90) sheet.close();
  };
  sheet.addEventListener('touchend', ({ changedTouches }) => { if (from !== null) release(changedTouches[0].clientY - from); });
  sheet.addEventListener('touchcancel', () => release(0));
  // The message may have moved into this sheet, where it would stay hidden.
  sheet.addEventListener('close', liftMessage);
}

export const bar = (id, title, sheet) => h('div', { className: 'bar' },
  h('h2', { id, textContent: title }),
  h('button', { type: 'button', className: 'text', textContent: 'Done', onclick: () => sheet.close() }));

// Replaces what a sheet shows and opens it. The message may still be inside, and must not be thrown away with the rest.
export function fill(sheet, ...content) {
  document.body.append($('message'));
  sheet.replaceChildren(...content.filter(Boolean));
  if (!sheet.open) sheet.showModal();
  liftMessage();
}

function openPicker({ title, groups, text, swatch }, current, onpick) {
  const sheet = $('picker');
  const entry = (value) => {
    return h('button', {
      type: 'button',
      className: 'row',
      ariaPressed: String(value === current),
      onclick: () => {
        sheet.close();
        if (value !== current) onpick(value);
      },
    }, swatch && dot(swatch(value)), h('span', { textContent: text(value) }), value === current && icon('check'));
  };
  fill(sheet, bar('picker-title', title, sheet), ...groups.flatMap((group) => [
    group.title && h('p', { className: 'label', textContent: group.title }),
    h('div', { className: group.tiles ? 'numbers' : 'group' }, ...group.values.map(entry)),
  ]).filter(Boolean));
  sheet.scrollTop = 0;
  sheet.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' });
}

function dot(colour) {
  const el = h('i', { className: 'dot' });
  el.style.background = colour;
  return el;
}

// A button that opens a sheet to pick one value. Used like a select: value, disabled and onchange.
// shortText is what the button itself shows, when that differs from the text in the sheet.
export function choice({ id = '', title, groups, text = label, shortText = text, swatch, className = 'row picks', onchange }) {
  let value;
  const shown = h('span', { className: 'value' });
  const el = h('button', {
    type: 'button',
    id,
    className,
    ariaHasPopup: 'dialog',
    onclick: () => openPicker({ title, groups, text, swatch }, value, (picked) => {
      el.value = picked;
      onchange(el);
    }),
  }, h('span', { className: 'name', textContent: title }), shown);
  Object.defineProperty(el, 'value', {
    get: () => value,
    set: (next) => {
      value = next;
      shown.replaceChildren(...(next && swatch ? [dot(swatch(next))] : []), next ? shortText(next) : 'Choose…');
    },
  });
  return el;
}

const wears = (limit) => (limit === null ? 'Never' : `${limit} ${Number(limit) === 1 ? 'wear' : 'wears'}`);

// Picks a wear limit: "usual", "never" or a number as text. usual() gives the limit that applies by itself.
export const wearChoice = ({ usual, ...props }) => choice({
  ...props,
  groups: [
    { values: ['usual', 'never'] },
    { title: 'Wash after this many wears', tiles: true, values: Array.from({ length: 20 }, (_, i) => String(i + 1)) },
  ],
  text: (value) => (value === 'usual' ? `Usual: ${wears(usual()).toLowerCase()}` : value === 'never' ? 'Never wash' : value),
  shortText: (value) => wears(value === 'usual' ? usual() : value === 'never' ? null : value),
});
export const readWears = (value) => (value === 'usual' ? undefined : value === 'never' ? null : Number(value));
export const showWears = (limit) => (limit === undefined ? 'usual' : String(limit ?? 'never'));

export const textField = (title, props, prefix) => {
  const input = h('input', { type: 'text', maxLength: 40, autocomplete: 'off', enterKeyHint: 'done', ...props });
  const el = h('label', { className: 'field' }, h('span', { textContent: title }),
    h('span', { className: 'box' }, prefix && h('span', { className: 'soft', textContent: prefix }), input));
  return { el, input };
};

// A sheet to add or change one thing. Nothing is saved until Save is tapped. onsaved runs once the sheet is closed.
export function openForm({ title, content, saveText = 'Save', onsave, onsaved, removeText, onremove }) {
  const sheet = $('form');
  const save = h('button', { className: 'text strong', textContent: saveText });
  // Near the top, where the phone's keyboard does not cover it.
  const issue = h('p', { className: 'problem', role: 'alert', hidden: true });
  const form = h('form', {
    noValidate: true,
    onsubmit: (event) => {
      event.preventDefault();
      issue.hidden = true;
      run(save, async () => {
        try {
          await onsave();
        } catch (e) {
          // Closed in the meantime, so it is shown on the page instead.
          if (!form.isConnected || !sheet.open) throw e;
          issue.textContent = problem(e);
          issue.hidden = false;
          return;
        }
        // Cancelled in the meantime.
        if (!form.isConnected || !sheet.open) return;
        sheet.close();
        onsaved?.();
      });
    },
  },
  h('div', { className: 'bar three' },
    h('button', { type: 'button', className: 'text', textContent: 'Cancel', onclick: () => sheet.close() }),
    h('h2', { id: 'form-title', textContent: title }),
    save),
  issue,
  ...content,
  onremove && h('div', { className: 'group' }, twoTap({ type: 'button', className: 'danger', textContent: removeText }, 'Tap again to remove', async () => {
    await onremove();
    if (form.isConnected) sheet.close();
  })));
  fill(sheet, form);
}
