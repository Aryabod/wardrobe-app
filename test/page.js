// Just enough of a page to run every screen without a browser.
// shortcut: no layout, no real events and only simple selectors, use a browser for anything about looks.
const camel = (name) => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());

class Element {
  constructor(tag) {
    Object.assign(this, { tag, id: '', className: '', nodes: [], parent: null, dataset: {}, attributes: {}, listeners: {}, hidden: false, open: false });
    this.style = { setProperty() {} };
    this.classList = { toggle: () => {}, add: () => {}, remove: () => {} };
  }

  get children() { return this.nodes.filter((node) => node instanceof Element); }

  get firstChild() { return this.nodes[0]; }

  get lastChild() { return this.nodes.at(-1); }

  get isConnected() { return this === body || Boolean(this.parent?.isConnected); }

  get textContent() { return this.nodes.map((node) => (node instanceof Element ? node.textContent : node)).join(' '); }

  set textContent(text) { this.replaceChildren(...(text === '' ? [] : [String(text)])); }

  append(...nodes) { nodes.forEach((node) => this.insertBefore(node, null)); }

  insertBefore(node, next) {
    if (node instanceof Element) {
      node.remove();
      node.parent = this;
    }
    this.nodes.splice(next ? this.nodes.indexOf(next) : this.nodes.length, 0, node instanceof Element ? node : String(node));
  }

  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = null;
    this.nodes = [];
    this.append(...nodes);
  }

  replaceWith(node) {
    this.parent.insertBefore(node, this);
    this.remove();
  }

  remove() {
    if (this.parent) this.parent.nodes = this.parent.nodes.filter((node) => node !== this);
    this.parent = null;
  }

  get all() { return this.children.flatMap((child) => [child, ...child.all]); }

  // Like "button.tile[data-tab=care]".
  is(selector) {
    return selector.match(/[.#]?[\w-]+|\[[^\]]+\]/g).every((part) => {
      if (part[0] === '.') return this.className.split(' ').includes(part.slice(1));
      if (part[0] === '#') return this.id === part.slice(1);
      if (part[0] !== '[') return this.tag === part;
      const [name, wanted] = part.slice(1, -1).split('=');
      const value = name.startsWith('data-') ? this.dataset[camel(name.slice(5))] : this[camel(name)];
      return wanted === undefined ? Boolean(value) : String(value) === wanted;
    });
  }

  matches(selector) { return selector === ':disabled' ? Boolean(this.disabled) : this.is(selector); }

  closest(selector) { return this.is(selector) ? this : this.parent?.closest(selector) ?? null; }

  querySelectorAll(selectors) {
    return this.all.filter((el) => selectors.split(',').some((selector) => {
      const [last, ...outer] = selector.trim().split(' ').reverse();
      let at = el;
      return el.is(last) && outer.every((one) => { at = at.parent?.closest(one); return at; });
    }));
  }

  querySelector(selectors) { return this.querySelectorAll(selectors)[0] ?? null; }

  setAttribute(name, value) { this.attributes[name] = value; }

  removeAttribute(name) { delete this.attributes[name]; }

  toggleAttribute(name, on) { this.attributes[name] = on; }

  addEventListener(name, action) { this.listeners[name] = action; }

  showModal() { this.open = true; }

  // Closing takes the focus from the field that has it.
  close() {
    this.open = false;
    const { activeElement } = document;
    document.activeElement = null;
    activeElement?.onblur?.();
    this.listeners.close?.();
  }

  click() { return this.disabled ? undefined : this.onclick?.({ target: this }); }

  focus() {}

  scrollIntoView() {}

  getContext() { return { fillRect() {}, drawImage() {} }; }

  toBlob(done) { done(new Blob(['x'])); }
}

export const body = new Element('body');

// Builds the parts of index.html that have an id, and the navigation bar.
export function openPage(html) {
  for (const [all, tag, id] of html.matchAll(/<(\w+)[^>]*\sid="([\w-]+)"[^>]*>/g)) {
    body.append(Object.assign(new Element(tag), { id, hidden: all.endsWith(' hidden>') }));
  }
  body.append(new Element('nav'));
  const make = (tag) => new Element(tag);
  Object.assign(globalThis, {
    document: {
      body, hidden: false, createElement: make, createElementNS: (_, tag) => make(tag), addEventListener() {},
      getElementById: (id) => body.all.find((el) => el.id === id) ?? null,
      querySelector: (selector) => body.querySelector(selector),
      querySelectorAll: (selector) => body.querySelectorAll(selector),
    },
    location: { hash: '' },
    addEventListener() {},
    scrollTo() {},
    createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
  });
}
