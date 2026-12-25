import { h, picture, titleOf } from '../ui.js';
import { openForm } from '../sheets.js';
import { isCutOut } from '../core/examples.js';
import { layOut } from '../core/outfits.js';
import { tileContent, updateTile } from './items.js';

// Lays the pieces out as an outfit when all of them are cut out, and as a grid of photos otherwise.
export function outfitPicture(items, onpick) {
  const pieces = items.map((item) => (onpick
    ? h('button', { className: 'piece', ariaLabel: titleOf(item), onclick: () => onpick(item) }, picture(item))
    : h('div', { className: 'piece', role: 'img', ariaLabel: titleOf(item) }, picture(item))));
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

// A sheet to tick clothes in. onpicked gets their ids once it is closed. count: how many it has to be, if that matters.
export function tickClothes({ title, note, items, count, onpicked }) {
  const tiles = items.map((item) => {
    const el = h('label', { className: 'tile' }, ...tileContent(item), h('input', { type: 'checkbox', className: 'pick', value: item.id }));
    updateTile(el, item);
    return el;
  });
  const picked = () => tiles.map((el) => el.querySelector('input')).filter((box) => box.checked).map((box) => box.value);
  openForm({
    title,
    content: [note && h('p', { className: 'note', textContent: note }), h('div', { className: 'grid' }, ...tiles)].filter(Boolean),
    onsave: async () => {
      if (count ? picked().length !== count : !picked().length) throw new Error(count ? `Tick ${count} pieces.` : 'Tick at least one piece.');
    },
    onsaved: () => onpicked(picked()),
  });
}
