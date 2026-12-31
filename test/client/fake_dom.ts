/** A small stand-in DOM (no DOM library in the tests): enough to draw a screen, find its buttons and press them. */
export class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = '';
  id = '';
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  value = ''; type = ''; title = ''; checked = false; disabled = false; hidden = false; placeholder = ''; maxLength = 0; inputMode = '';
  scrollTop = 0; scrollLeft = 0; scrollHeight = 0; clientHeight = 0; scrollWidth = 0; clientWidth = 0;
  private own: string | null = null;
  private on = new Map<string, ((e: unknown) => void)[]>();
  constructor(readonly tagName: string, text: string | null = null) { this.own = text; }
  get textContent(): string { return this.own ?? this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.own = t; this.children = []; }
  get isConnected(): boolean { return !!this.parent; }
  get firstElementChild(): FakeNode | null { return this.children[0] ?? null; }
  appendChild(c: FakeNode): FakeNode { c.parent = this; this.children.push(c); return c; }
  replaceChildren(...cs: FakeNode[]): void { for (const c of this.children) c.parent = null; this.own = null; this.children = []; for (const c of cs) this.appendChild(c); }
  remove(): void { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  setAttribute(k: string, v: string): void { this.attrs[k] = v; }
  getAttribute(k: string): string | null { return this.attrs[k] ?? null; }
  removeAttribute(k: string): void { delete this.attrs[k]; }
  addEventListener(t: string, f: (e: unknown) => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  removeEventListener(t: string, f: (e: unknown) => void): void { this.on.set(t, (this.on.get(t) ?? []).filter((x) => x !== f)); }
  fire(t: string, e: object = {}): void { for (const f of [...(this.on.get(t) ?? [])]) f({ target: this, stopPropagation: () => {}, preventDefault: () => {}, ...e }); }
  click(): void { this.fire('click'); }
  focus(): void { focused = this; }
  scrollIntoView(): void {}
  classList = {
    add: (...cs: string[]): void => { for (const c of cs) if (!this.has(c)) this.className = `${this.className} ${c}`.trim(); },
    remove: (c: string): void => { this.className = this.className.split(' ').filter((x) => x !== c).join(' '); },
    toggle: (c: string, on?: boolean): void => { if (on ?? !this.has(c)) this.classList.add(c); else this.classList.remove(c); },
    contains: (c: string): boolean => this.has(c),
  };
  contains(n: unknown): boolean { return this.all().includes(n as FakeNode); }
  has(c: string): boolean { return this.className.split(' ').includes(c); }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  byClass(c: string): FakeNode[] { return this.all().filter((n) => n.has(c)); }
  buttons(): FakeNode[] { return this.all().filter((n) => n.tagName === 'button'); }
  button(text: string): FakeNode {
    const b = this.buttons().find((n) => n.textContent.includes(text));
    if (!b) throw new Error(`no button "${text}" among: ${this.buttons().map((n) => n.textContent).join(' | ')}`);
    return b;
  }
  querySelectorAll(): FakeNode[] { return []; }
  querySelector(): FakeNode | null { return null; }
}

export let focused: FakeNode | null = null;

/** Put a stand-in `document` and `window` (with this storage) in place. Answers the page and a function that undoes it. */
export function fakePage(store: Map<string, string> = new Map()): { app: FakeNode; body: FakeNode; doc: FakeNode; restore: () => void } {
  const doc = new FakeNode('#document'), app = new FakeNode('div'), body = new FakeNode('body');
  app.id = 'app';
  doc.appendChild(body);
  body.appendChild(app);
  const g = globalThis as Record<string, unknown>;
  const had = { document: g['document'], window: g['window'], requestAnimationFrame: g['requestAnimationFrame'], DOMParser: g['DOMParser'] };
  g['document'] = Object.assign(doc, {
    createElement: (t: string) => new FakeNode(t), createElementNS: (_ns: string, t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t),
    getElementById: (id: string) => doc.all().find((n) => n.id === id) ?? null,
    body, documentElement: { scrollHeight: 0 }, activeElement: body,
  });
  g['DOMParser'] = class { parseFromString(): unknown { return { body: { firstElementChild: { namespaceURI: 'svg' } } }; } };
  g['window'] = {
    scrollY: 0, innerHeight: 844, scrollTo: () => {}, addEventListener: () => {}, removeEventListener: () => {}, setTimeout: () => 0, clearTimeout: () => {},
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  };
  g['requestAnimationFrame'] = () => 0;
  return { app, body, doc, restore: () => Object.assign(g, had) };
}
