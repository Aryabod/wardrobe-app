import { $, h, euro, label, renderList, run, segments } from '../ui.js';
import { icon } from '../icons.js';
import { state, typedItems } from '../store.js';
import { checkPiece, findIdeas, gapsNow } from '../stylist.js';
import { itemName } from '../core/vocabulary.js';
import { itemTile } from './items.js';

const TITLES = { top: 'Tops', bottom: 'Trousers', shoes: 'Shoes', 'outer layer': 'Jacket or coat' };

let tierName = null;
let shownTiers = '';
const tierNow = () => state.settings.budgets.find((tier) => tier.name === tierName) ?? state.settings.budgets[0];

export function renderShop() {
  const { budgets } = state.settings;
  const tiers = JSON.stringify(budgets);
  if (tiers !== shownTiers) {
    shownTiers = tiers;
    const picked = tierNow().name;
    const control = segments('tier', 'Budget', budgets.map((tier) => tier.name), (name) => { tierName = name; renderShop(); });
    for (const input of control.querySelectorAll('input')) input.checked = input.value === picked;
    $('tiers').replaceChildren(control);
  }
  const tier = tierNow();
  const empty = !typedItems().length;
  const gaps = empty ? [] : gapsNow();
  $('check').hidden = empty;
  $('gaps').hidden = !gaps.length;
  renderList(
    $('gap-list'),
    gaps.map((gap) => ({ ...gap, id: `${gap.kind}|${gap.occasion}` })),
    (gap) => h('li', { className: 'row' }, h('span', {}, h('b', { textContent: TITLES[gap.kind] }), h('span', { className: 'soft', textContent: gap.occasion ? ` for ${gap.occasion}` : ' for this season' })), h('span', { className: 'soft' })),
    (el, gap) => { el.lastChild.textContent = `${gap.have} of ${gap.want}`; },
  );
  $('no-clothes').hidden = !state.ready || !empty;
  $('ideas').hidden = empty;
  const saved = state.daily.shopping?.[tier.name];
  $('idea-hint').textContent = `${gaps.length ? '' : 'You have enough basics. '}Pieces that add outfits or lift the ones you have, up to ${euro(tier.max)} each.`;
  if (!$('find-ideas').disabled) $('find-ideas').textContent = saved ? 'Find new ideas' : 'Find ideas';
  $('idea-list').replaceChildren(...(saved?.ideas ?? []).map((idea) => h('article', { className: 'card idea' },
    h('div', { className: 'head' }, h('h3', { textContent: label(idea.piece) }), h('span', { className: 'price', textContent: `about ${euro(idea.price)}` })),
    h('p', { textContent: idea.why }),
    'newOutfits' in idea && h('p', {}, h('b', { textContent: gain(idea.newOutfits) })),
    idea.goesWith && h('p', { className: 'soft small', textContent: `Goes with ${idea.goesWith}` }))));
}

const gain = (count) => (count ? `About ${count} new outfit${count === 1 ? '' : 's'}` : 'Lifts outfits you have');

const shelf = (title, items) => items.length > 0 && h('div', { className: 'band' },
  h('h2', { textContent: title }), h('div', { className: 'grid' }, ...items.map(itemTile)));

let photoShown = '';
function showCheck({ tags, picture, title, text, why, similar, goesWith }) {
  URL.revokeObjectURL(photoShown);
  photoShown = URL.createObjectURL(picture);
  // Only a cut-out is something else than a JPEG.
  const photo = h('img', { src: photoShown, className: picture.type === 'image/jpeg' ? 'checked' : 'checked cut', alt: label(itemName(tags)) });
  $('check-result').replaceChildren(photo, h('p', {}, h('b', { className: 'verdict', textContent: title })),
    h('p', { textContent: text }), why && h('p', { className: 'soft', textContent: why }));
  $('check-more').replaceChildren(...[shelf('Already yours', similar), shelf('Goes with', goesWith.slice(0, 6))].filter(Boolean));
}

function buyCheck() {
  const text = h('span', { textContent: 'Choose a photo' });
  const status = h('p', { className: 'soft', role: 'status', textContent: 'Take a photo in the shop and compare it with your clothes.' });
  const file = h('input', {
    type: 'file',
    id: 'check-photo',
    accept: 'image/*',
    onchange: () => {
      const [picked] = file.files;
      if (!picked) return;
      run(file, async () => {
        file.value = '';
        $('check-result').replaceChildren();
        $('check-more').replaceChildren();
        status.textContent = 'Looking at your photo…';
        try {
          showCheck(await checkPiece(picked));
          text.textContent = 'Check another';
        } finally {
          status.textContent = 'Take a photo in the shop and compare it with your clothes.';
        }
      });
    },
  });
  return h('div', { id: 'check' },
    h('div', { className: 'stage' }, h('h2', { textContent: 'Should I buy this?' }), status,
      h('div', { id: 'check-result', role: 'status' }), h('label', { className: 'button primary' }, text, file)),
    h('div', { id: 'check-more' }));
}

export function setupShop() {
  const find = h('button', {
    id: 'find-ideas',
    className: 'primary',
    onclick: async () => {
      await run(find, () => {
        find.textContent = 'Looking for ideas…';
        return findIdeas(tierNow());
      });
      renderShop();
    },
  });
  $('shop').append(
    buyCheck(),
    h('div', { id: 'gaps' }, h('p', { className: 'label', textContent: 'What you have for this season' }), h('ul', { id: 'gap-list', className: 'group' })),
    h('div', { id: 'ideas' },
      h('div', { className: 'card' },
        h('h2', { textContent: 'Get more outfits' }), h('p', { id: 'idea-hint', className: 'soft' }),
        h('div', { id: 'tiers' }), h('div', { className: 'actions' }, find)),
      h('div', { id: 'idea-list' })),
    h('div', { id: 'no-clothes', className: 'empty' }, icon('shop'),
      h('h2', { textContent: 'Add your clothes first' }), h('p', { textContent: 'Then this shows what your wardrobe lacks.' })),
  );
}
