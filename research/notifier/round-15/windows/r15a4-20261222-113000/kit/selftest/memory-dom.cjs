'use strict';
// Minimal offline DOM used only by the self-test page. Browser-side functions submitted
// through evalPage execute unchanged against this tree; no source-text dispatch is used.

function kebabToCamel(s) { return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }
function camelToKebab(s) { return s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()); }

function parseSimpleSelector(part) {
  const spec = { tag: null, id: null, classes: [], attrs: [] };
  let s = part.trim();
  const tagM = s.match(/^[a-zA-Z][\w-]*/);
  if (tagM) { spec.tag = tagM[0].toLowerCase(); s = s.slice(tagM[0].length); }
  while (s.length) {
    let m;
    if ((m = s.match(/^#([\w-]+)/))) { spec.id = m[1]; s = s.slice(m[0].length); continue; }
    if ((m = s.match(/^\.([\w-]+)/))) { spec.classes.push(m[1]); s = s.slice(m[0].length); continue; }
    if ((m = s.match(/^\[([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/))) {
      spec.attrs.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? null, quoted: m[2] !== undefined || m[3] !== undefined });
      s = s.slice(m[0].length); continue;
    }
    throw new Error(`memory-dom: unsupported selector fragment ${part}`);
  }
  return spec;
}

function matchesSimple(el, spec) {
  if (spec.tag && el.tagName.toLowerCase() !== spec.tag) return false;
  if (spec.id && el.getAttribute('id') !== spec.id) return false;
  const cls = String(el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
  for (const c of spec.classes) if (!cls.includes(c)) return false;
  for (const a of spec.attrs) {
    if (!el.hasAttribute(a.name)) return false;
    if (a.value !== null && el.getAttribute(a.name) !== a.value) return false;
  }
  return true;
}

function parseSelector(selector) {
  return String(selector).split(',').map((raw) => {
    // All selectors used by the acceptance page are tag/class/id/attribute compounds
    // separated by descendant whitespace. Keep attribute spaces intact.
    const tokens = [];
    let cur = '', bracket = 0;
    for (const ch of raw.trim()) {
      if (ch === '[') bracket++;
      if (ch === ']') bracket--;
      if (/\s/.test(ch) && bracket === 0) { if (cur) { tokens.push(cur); cur = ''; } }
      else cur += ch;
    }
    if (cur) tokens.push(cur);
    if (!tokens.length) throw new Error('memory-dom: empty selector');
    return tokens.map(parseSimpleSelector);
  });
}

class MemoryElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName).toUpperCase();
    this.nodeName = this.tagName;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.children = [];
    this._attrs = new Map();
    this._ownText = '';
    this._listeners = new Map();
    this.disabled = false;
    this.checked = false;
    this.selected = false;
    this.value = '';
    this.hidden = false;
    this.dataset = {};
    this.style = {};
    this._rect = { width: 320, height: 32, top: 100, left: 100, bottom: 132, right: 420 };
  }
  get parentElement() { return this.parentNode; }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get type() { return this.getAttribute('type') || ''; }
  set type(v) { this.setAttribute('type', v); }
  getAttribute(name) {
    const key = String(name).toLowerCase();
    return this._attrs.has(key) ? this._attrs.get(key) : null;
  }
  setAttribute(name, value) { this._attrs.set(String(name).toLowerCase(), String(value)); }
  removeAttribute(name) { this._attrs.delete(String(name).toLowerCase()); }
  hasAttribute(name) { return this._attrs.has(String(name).toLowerCase()); }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild(child) {
    const i = this.children.indexOf(child);
    if (i >= 0) { this.children.splice(i, 1); child.parentNode = null; }
    return child;
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  replaceChildren(...nodes) { for (const c of this.children.slice()) this.removeChild(c); for (const n of nodes) this.appendChild(n); }
  append(...nodes) { for (const n of nodes) this.appendChild(n); }
  get ownText() { return this._ownText; }
  set ownText(v) { this._ownText = String(v ?? ''); }
  get textContent() { return [this._ownText, ...this.children.map((c) => c.textContent)].filter(Boolean).join('\n'); }
  set textContent(v) { this.replaceChildren(); this._ownText = String(v ?? ''); }
  get innerText() { return [this._ownText, ...this.children.map((c) => c.innerText)].filter((x) => x !== '').join('\n'); }
  set innerText(v) { this.replaceChildren(); this._ownText = String(v ?? ''); }
  get innerHTML() { return this.innerText; }
  set innerHTML(v) { this.innerText = v; }
  matches(selector) { return parseSelector(selector).some((complex) => this._matchesComplex(complex, complex.length - 1)); }
  _matchesComplex(complex, idx, scopeRoot = null) {
    if (!matchesSimple(this, complex[idx])) return false;
    if (idx === 0) return true;
    let p = this.parentNode;
    while (p && p !== scopeRoot?.parentNode) {
      if (this.ownerDocument && p instanceof MemoryElement && p._matchesComplex(complex, idx - 1, scopeRoot)) return true;
      p = p.parentNode;
    }
    return false;
  }
  _descendants(out = []) { for (const c of this.children) { out.push(c); c._descendants(out); } return out; }
  querySelectorAll(selector) {
    const parsed = parseSelector(selector);
    return this._descendants().filter((el) => parsed.some((complex) => el._matchesComplex(complex, complex.length - 1, this)));
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(type, fn) { if (!this._listeners.has(type)) this._listeners.set(type, []); this._listeners.get(type).push(fn); }
  removeEventListener(type, fn) { const a = this._listeners.get(type); if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  dispatchEvent(ev) {
    const event = typeof ev === 'string' ? { type: ev } : ev;
    event.target = this; event.currentTarget = this; event.defaultPrevented = false;
    event.preventDefault = () => { event.defaultPrevented = true; };
    event.stopPropagation = () => { event._stopped = true; };
    for (const fn of (this._listeners.get(event.type) || []).slice()) fn.call(this, event);
    return !event.defaultPrevented;
  }
  click() {
    if (this.disabled) return;
    if (this.tagName === 'INPUT' && this.type.toLowerCase() === 'checkbox') this.checked = !this.checked;
    if (this.tagName === 'INPUT' && this.type.toLowerCase() === 'radio') this.checked = true;
    this.dispatchEvent({ type: 'click' });
    if (this.tagName === 'INPUT') this.dispatchEvent({ type: 'change' });
    this.ownerDocument._clicked(this);
  }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null; }
  scrollIntoView() {}
  getBoundingClientRect() { return { ...this._rect }; }
  getClientRects() { return [this.getBoundingClientRect()]; }
  setRect(r) { Object.assign(this._rect, r); return this; }
}

class MemoryDocument {
  constructor() { this.body = new MemoryElement('body', this); this.activeElement = null; this._onClick = null; this._selection = { ranges: [], removeAllRanges() { this.ranges = []; }, addRange(r) { this.ranges.push(r); } }; }
  createElement(tag) { return new MemoryElement(tag, this); }
  createTextNode(text) { const e = new MemoryElement('#text', this); e._ownText = String(text); return e; }
  querySelectorAll(sel) { return this.body.querySelectorAll(sel); }
  querySelector(sel) { return this.body.querySelector(sel); }
  getElementById(id) { return this.querySelector('#' + id); }
  createRange() { return { el: null, selectNodeContents(el) { this.el = el; }, collapse() {}, insertNode(node) { if (this.el) this.el.appendChild(node); } }; }
  _clicked(el) { if (this._onClick) this._onClick(el); }
}

function makeEl(doc, tag, options = {}) {
  const el = doc.createElement(tag);
  if (options.id) el.id = options.id;
  if (options.cls) el.className = Array.isArray(options.cls) ? options.cls.join(' ') : options.cls;
  if (options.attrs) for (const [k, v] of Object.entries(options.attrs)) el.setAttribute(k, v);
  if (options.text !== undefined) el.ownText = options.text;
  if (options.children) for (const c of options.children) if (c) el.appendChild(c);
  if (options.on) for (const [k, fn] of Object.entries(options.on)) el.addEventListener(k, fn);
  if (options.rect) el.setRect(options.rect);
  return el;
}

module.exports = { MemoryElement, MemoryDocument, makeEl, parseSelector };
