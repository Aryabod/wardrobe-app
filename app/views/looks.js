import { $, h, openTab, run } from '../ui.js';
import { bar, fill } from '../sheets.js';
import { addLook } from '../store.js';
import { checkMirror, copyLook, describeLookbook, showOutfit } from '../stylist.js';
import { inOrder } from '../core/outfits.js';
import { notClean } from './diary.js';
import { outfitPicture } from './outfit.js';

// A button that asks for a photo and shows what comes back in a sheet.
function photoButton({ id, className, text, busyText, action }) {
  const words = h('span', { textContent: text });
  const file = h('input', {
    type: 'file',
    id,
    accept: 'image/*',
    onchange: () => {
      const [picked] = file.files;
      if (!picked) return;
      run(file, async () => {
        file.value = '';
        words.textContent = busyText;
        try {
          await action(picked);
        } finally {
          words.textContent = text;
        }
      });
    },
  });
  return h('label', { className: `button ${className}` }, words, file);
}

const list = (title, lines) => lines.length > 0 && h('div', {}, h('p', { className: 'label', textContent: title }),
  h('ul', { className: 'group' }, ...lines.map((line) => h('li', { className: 'row', textContent: line }))));

function showCopy({ outfit, different, missing }) {
  const sheet = $('picker');
  const items = outfit && inOrder(outfit);
  const dirty = items && notClean(items);
  const wear = h('button', {
    className: 'primary',
    textContent: 'Use this outfit',
    onclick: () => run(wear, async () => {
      await showOutfit({ ids: items.map(({ id }) => id), title: 'Your version', why: different.length ? `Compared with the picture: ${different.join('; ')}.` : 'The closest to the picture.', tip: '' });
      sheet.close();
      openTab('today');
    }),
  });
  fill(sheet, bar('picker-title', items ? 'Your version' : 'Not with these clothes', sheet),
    items ? h('div', { className: 'frame' }, outfitPicture(items)) : h('p', { className: 'note top', textContent: 'You have nothing close enough to make this look.' }),
    items && list('What is different', different),
    list('You would need', missing),
    dirty && h('p', { className: 'note top', textContent: `Not clean or not here: ${dirty}` }),
    items && !dirty && h('div', { className: 'actions' }, wear));
  sheet.scrollTop = 0;
}

export const copyCard = () => h('div', { className: 'card' },
  h('h2', { textContent: 'Copy a look' }),
  h('p', { className: 'soft', textContent: 'Saw an outfit you like? Add a picture and get the closest version from your own clothes.' }),
  photoButton({ id: 'copy-photo', className: '', text: 'Choose a picture', busyText: 'Looking at the outfit…', action: async (file) => showCopy(await copyLook(file)) }));

export const mirrorButton = (option) => photoButton({
  id: 'mirror-photo',
  className: 'text',
  text: 'Check me',
  busyText: 'Looking…',
  action: async (file) => {
    const { good, text } = await checkMirror(file, option);
    const sheet = $('picker');
    const url = URL.createObjectURL(file);
    sheet.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
    const keep = h('button', {
      textContent: 'Add to lookbook',
      onclick: () => run(keep, async () => {
        await addLook(file);
        sheet.close();
        await describeLookbook();
      }),
    });
    fill(sheet, bar('picker-title', good ? 'Good to go' : 'One change', sheet),
      h('p', { className: 'note top', textContent: text }),
      h('div', { className: 'frame' }, h('img', { src: url, alt: '' })),
      h('p', { className: 'note top', textContent: 'The photo is not saved, unless you add it to your lookbook.' }),
      h('div', { className: 'actions' }, keep));
    sheet.scrollTop = 0;
  },
});
