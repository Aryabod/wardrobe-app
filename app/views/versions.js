import { h, picture, run } from '../ui.js';
import { findVersions } from '../stylist.js';
import { COLOURS, PATTERNS } from '../core/vocabulary.js';

const NONE = 'none';
// The two choices that can stay empty. A choice always shows a value, so that is "none" here.
export const EXTRA_LOOKS = {
  colour2: { title: 'Second colour', groups: [{ values: [NONE, ...Object.keys(COLOURS)] }], swatch: (colour) => COLOURS[colour] ?? 'transparent' },
  pattern: { title: 'Pattern', groups: [{ values: [NONE, ...PATTERNS] }] },
};
export const readLook = (value) => (value === NONE ? null : value);
export const showLook = (value) => value ?? NONE;

export const photoLink = (url) => h('a', { className: 'text small', href: url, target: '_blank', rel: 'noreferrer', textContent: 'See its photo' });

// Looks a named piece up on the web and draws every version that was found. piece() gives what it is now, onpick gets the picked one.
export function versionFinder(piece, onpick) {
  const START = 'Find it on the web';
  const list = h('div', { className: 'versions' });
  const find = h('button', {
    type: 'button',
    className: 'text',
    textContent: START,
    onclick: () => run(find, async () => {
      find.textContent = 'Searching the web…';
      try {
        const { type, example, name } = piece();
        const versions = await findVersions(name);
        // Renamed in the meantime.
        if (piece().name !== name) return;
        list.replaceChildren(...versions.map((version) => {
          const pick = h('button', { type: 'button', className: 'tile', onclick: () => run(pick, async () => {
            await onpick(version);
            // The piece itself shows it now.
            list.replaceChildren();
          }) },
            picture({ type, example, ...version }), h('b', { textContent: version.name }));
          return h('div', {}, pick, version.link && photoLink(version.link));
        }));
      } finally {
        find.textContent = START;
      }
    }),
  });
  return h('div', { className: 'finder' }, find, list);
}
