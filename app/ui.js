import { photoUrl } from './platform.js';
import { exampleUrl } from './examples.js';
import { exampleOf } from './core/examples.js';
import { itemName } from './core/vocabulary.js';

export const $ = (id) => document.getElementById(id);

// Builds an element. Text is always set as text, never as markup.
export function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((child) => child != null && child !== false));
  return el;
}

// What a picture shows: a stored photo, an example in the item's colour, or nothing.
const shows = (item) => item.cut || item.photo || (exampleOf(item) ? [exampleOf(item), item.colour, item.colour2, item.pattern].join(' ') : '');

// A piece that is not saved brings the address of its photo itself.
// A photo, an example when there is no photo, or an empty frame when there is no example either.
export function picture(item) {
  const { photo, cut } = item;
  const example = exampleOf(item);
  let el;
  // Lazy comes first: Safari starts loading as soon as the address is set.
  if (cut || photo) el = h('img', { loading: 'lazy', src: item.url ?? photoUrl(cut || photo), className: cut ? 'cut' : '', alt: '' });
  else if (example) {
    el = h('img', { className: 'cut', alt: '' });
    // Without the file the space stays empty, like a photo that does not load.
    exampleUrl(example, item).then((url) => { el.src = url; }, () => {});
  } else el = h('div', { className: 'blank' });
  el.dataset.shows = shows(item);
  return el;
}

// Swaps the picture inside an element only when it changed, so it does not flicker.
export function updatePicture(parent, item) {
  const old = parent.querySelector('img, .blank');
  if (old.dataset.shows !== shows(item)) old.replaceWith(picture(item));
}

export const compact = () => location.hash === '#widget';
export function openTab(name) {
  // The compact view only has today's outfit.
  if (compact()) location.hash = '';
  document.querySelector(`nav [data-tab=${name}]`).click();
}

export const dayName = (date, weekday = 'long') => new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday, day: 'numeric', month: 'long' });
export const capital = (value) => value.charAt(0).toUpperCase() + value.slice(1);

export const euro = (price) => `€${Number.isInteger(price) ? price : price.toFixed(2)}`;

// For the app's own words: "light-blue" reads as "Light blue", "t-shirt" and "button-up" stay.
export const label = (value) => capital(value.replace(/(?<!\bt)-(?!up)/g, ' '));

// How an item is called on the page. A name of its own stays as it was written.
export const titleOf = (item) => item.name || label(itemName(item));

const PROBLEMS = {
  rate_limited: 'Usage limit reached. Try again later.',
  not_granted: 'This needs your permission. Reload the page to be asked again.',
  unavailable: 'Could not be reached. Check your connection and try again.',
  upstream_error: 'No answer came back. Try again.',
  invalid_json: 'No useful answer came back. Try again.',
  empty_completion: 'No useful answer came back. Try again.',
  images_unavailable: 'Photos cannot be read here.',
  image_rejected: 'This photo could not be read. Try another one.',
  session_expired: 'Sign in again, then reload the page.',
  quota_exceeded: 'Storage is full.',
  quota_or_state: 'Photo storage is full.',
  declined: 'The file was not saved.',
  server_not_connected: 'Connect Google Calendar in your account settings first.',
};
export const problem = (e) => PROBLEMS[e?.code] ?? e?.message ?? 'Something went wrong. Try again.';

// A modal dialog covers everything outside it. The last one is on top.
export const liftMessage = () => ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append($('message'));

let timer;
export function say(text) {
  liftMessage();
  $('message').textContent = text;
  $('message').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { $('message').hidden = true; }, 6000);
}

// Runs an action with its control disabled, and shows what went wrong.
export async function run(control, action) {
  control.disabled = true;
  $('message').hidden = true;
  try {
    await action();
  } catch (e) {
    say(problem(e));
  } finally {
    control.disabled = false;
  }
}

// A row of choices where one is always picked. onpick gets the value.
export function segments(name, title, values, onpick, current = values[0]) {
  const inputs = values.map((value) => h('input', {
    type: 'radio', name, value, checked: value === current, onchange: () => onpick(value),
  }));
  return h('fieldset', { className: 'segments', ariaLabel: title },
    ...inputs.map((input) => h('label', {}, input, capital(input.value))));
}

// A button that asks for a second tap, soon after the first, before it does something that cannot be undone.
export function twoTap(props, sureText, action) {
  let waiting;
  const reset = () => {
    delete button.dataset.sure;
    button.textContent = props.textContent;
  };
  const button = h('button', {
    ...props,
    onclick: async () => {
      if (button.dataset.sure) {
        clearTimeout(waiting);
        await run(button, action);
        reset();
        return;
      }
      button.dataset.sure = 'yes';
      button.textContent = sureText;
      waiting = setTimeout(reset, 6000);
    },
  });
  return button;
}

// Goes through a list one by one and stops at the usage limit, since the rest would fail too.
// failed: what was not done, with its place in the list. issues: problems with what was done.
export async function each(list, onProgress, action) {
  const failed = [];
  const issues = [];
  for (const [i, entry] of list.entries()) {
    onProgress(i + 1, list.length);
    try {
      const issue = await action(entry);
      if (issue) issues.push(issue);
    } catch (error) {
      const stop = error?.stop || error?.code === 'rate_limited';
      failed.push(...list.slice(i, stop ? undefined : i + 1).map((left, n) => ({ entry: left, place: i + n + 1, error })));
      if (stop) break;
    }
  }
  return { failed, issues };
}

// Updates a list in place, so photos do not reload and focus stays where it is.
export function renderList(parent, items, create, update) {
  const existing = new Map([...parent.children].map((el) => [el.dataset.id, el]));
  const wanted = items.map((item) => {
    const el = existing.get(item.id) ?? create(item);
    el.dataset.id = item.id;
    update(el, item);
    return el;
  });
  for (const el of existing.values()) if (!wanted.includes(el)) el.remove();
  wanted.forEach((el, i) => { if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null); });
}
