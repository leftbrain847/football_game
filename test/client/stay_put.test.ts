/**
 * Rules menus stay where they are (J, 2026-12-11: "selecting an option ... auto-scrolls to the top"). A change that
 * redraws its page goes through `stayPut` (src/client/nav/keep.ts): the window's scroll is put back and the changed
 * control has focus again. On a small stand-in DOM (no DOM library in the tests) whose page, like the live build's
 * League setup did, lands at the top whenever #app is redrawn. One test per menu type: the commissioner's rulebook
 * (League setup's and the hub's League rules, the League section's Rules tab) and the Sandbox's own tabs.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startFranchise, type FranchiseState } from '../../src/franchise';
import { rulesTab } from '../../src/client/league/rules';
import { stayPut } from '../../src/client/nav/keep';
import { mountSandbox } from '../../src/client/sandbox';

const VIEW_H = 844, PAGE_H = 5000;
let active: FakeNode | null = null;
let scrollY = 0, pageH = PAGE_H, jumps = true;

class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = '';
  id = '';
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  value = ''; type = ''; title = ''; checked = false; disabled = false; hidden = false; min = ''; max = ''; step = '';
  scrollTop = 0; scrollLeft = 0; scrollHeight = 0; clientHeight = 0; scrollWidth = 0; clientWidth = 0;
  private own: string | null = null;
  private on = new Map<string, ((e: unknown) => void)[]>();
  constructor(readonly tagName: string, text: string | null = null) { this.own = text; }
  get textContent(): string { return this.own ?? this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.own = t; this.children = []; }
  get isConnected(): boolean { let n: FakeNode | null = this; while (n.parent) n = n.parent; return n === doc; }
  get firstElementChild(): FakeNode | null { return this.children[0] ?? null; }
  appendChild(c: FakeNode): FakeNode { c.parent = this; this.children.push(c); return c; }
  append(...cs: FakeNode[]): void { for (const c of cs) this.appendChild(c); }
  replaceChildren(...cs: FakeNode[]): void {
    for (const c of this.children) c.parent = null;
    this.own = null; this.children = [];
    for (const c of cs) this.appendChild(c);
    if (active && !active.isConnected) active = null;
    // The jump J saw: the page lands at the top when #app is redrawn.
    if (this.id === 'app' && jumps) scrollY = 0;
  }
  setAttribute(k: string, v: string): void { this.attrs[k] = v; }
  getAttribute(k: string): string | null { return this.attrs[k] ?? null; }
  removeAttribute(k: string): void { delete this.attrs[k]; }
  addEventListener(t: string, f: (e: unknown) => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  removeEventListener(): void {}
  click(): void { for (let n: FakeNode | null = this; n; n = n.parent) for (const f of n.on.get('click') ?? []) f({ stopPropagation: () => {}, preventDefault: () => {} }); }
  focus(): void { active = this; }
  contains(n: unknown): boolean { return this.all().includes(n as FakeNode); }
  classList = {
    add: (...cs: string[]): void => { for (const c of cs) if (!this.has(c)) this.className = `${this.className} ${c}`.trim(); },
    remove: (c: string): void => { this.className = this.className.split(' ').filter((x) => x !== c).join(' '); },
    toggle: (c: string, on?: boolean): void => { if (on ?? !this.has(c)) this.classList.add(c); else this.classList.remove(c); },
    contains: (c: string): boolean => this.has(c),
  };
  has(c: string): boolean { return this.className.split(' ').includes(c); }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  /** Enough selectors for the code under test: `a, b` lists of `tag`, `.class`, `#id`, `[attr]`, with `>` and `:scope >`. */
  querySelectorAll(sel: string): FakeNode[] {
    const one = (n: FakeNode, s: string): boolean => s.startsWith('.') ? n.has(s.slice(1)) : s.startsWith('#') ? n.id === s.slice(1)
      : s === '[data-vs]' ? n.dataset['vs'] !== undefined : n.tagName === s;
    const hit = (n: FakeNode, s: string): boolean => {
      const [left, right] = s.split('>').map((x) => x.trim());
      if (right === undefined) return one(n, left!);
      return one(n, right) && !!n.parent && (left === ':scope' ? n.parent === this : one(n.parent, left!));
    };
    const list = sel.split(',').map((s) => s.trim());
    return this.all().slice(1).filter((n) => list.some((s) => hit(n, s)));
  }
  querySelector(sel: string): FakeNode | null { return this.querySelectorAll(sel)[0] ?? null; }
}

const doc = new FakeNode('#document');
const app = new FakeNode('div');
app.id = 'app';
doc.appendChild(app);
const body = new FakeNode('body');
doc.appendChild(body);

const g = globalThis as Record<string, unknown>;
const had = { document: g['document'], window: g['window'], requestAnimationFrame: g['requestAnimationFrame'], DOMParser: g['DOMParser'] };
beforeAll(() => {
  // The ideas' drawings are SVG (teams/svg.ts): enough of a parser to name the namespace, and elements made in it.
  g['DOMParser'] = class { parseFromString() { return { body: { firstElementChild: { namespaceURI: 'svg' } } }; } };
  g['document'] = Object.assign(doc, {
    createElementNS: (_ns: string, tag: string) => new FakeNode(tag),
    createElement: (t: string) => new FakeNode(t), createElementNS: (_ns: string, t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t),
    getElementById: (id: string) => doc.all().find((n) => n.id === id) ?? null,
    body, documentElement: { get scrollHeight() { return pageH; } },
  });
  Object.defineProperty(doc, 'activeElement', { get: () => active ?? body, configurable: true });
  g['window'] = {
    get scrollY() { return scrollY; }, innerHeight: VIEW_H,
    scrollTo: (_x: number, y: number) => { scrollY = Math.max(0, Math.min(pageH - VIEW_H, y)); },
    addEventListener: () => {}, removeEventListener: () => {}, setTimeout, clearTimeout, localStorage: undefined,
  };
  g['requestAnimationFrame'] = (f: () => void) => setTimeout(f, 0);
});
afterAll(() => { g['document'] = had.document; g['window'] = had.window; g['requestAnimationFrame'] = had.requestAnimationFrame; g['DOMParser'] = had.DOMParser; });
beforeEach(() => { app.replaceChildren(); active = null; scrollY = 0; pageH = PAGE_H; jumps = true; });
const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
const main = (): FakeNode => app.children[0]!;

const buttons = (): FakeNode[] => app.querySelectorAll('button');
const named = (text: string): FakeNode[] => buttons().filter((b) => b.textContent === text);

describe('stayPut: the shared fix', () => {
  it('a redraw that would land at the top keeps the scroll and the focused control, found again by its label', () => {
    const draw = (extra: number): void => { app.replaceChildren(...[...Array(extra).keys()].map((i) => new FakeNode('button', `new ${i}`)), new FakeNode('button', 'A'), new FakeNode('button', 'B')); };
    draw(0);
    scrollY = 1800;
    named('B')[0]!.focus();
    // Two controls appear above it: it's still B that gets focus back.
    stayPut(() => draw(2));
    expect(scrollY).toBe(1800);
    expect(active?.textContent).toBe('B');
    expect(active).toBe(named('B')[0]);
    // Without stayPut, the same redraw lands at the top and drops focus (the bug).
    draw(0);
    expect(scrollY).toBe(0);
    expect(active).toBeNull();
  });
  it('a tie (the label as far above as below) goes to the one below, where the removed control’s place moved', () => {
    const draw = (labels: string[]): void => { app.replaceChildren(...labels.map((t) => new FakeNode('button', t))); };
    draw(['P', 'X', 'Q']);
    named('X')[0]!.focus();
    stayPut(() => draw(['X', 'P', 'X']));
    expect(buttons().indexOf(active!)).toBe(2);
    // The same label at the same place wins outright.
    stayPut(() => draw(['X', 'X', 'X']));
    expect(buttons().indexOf(active!)).toBe(2);
  });

  it('only the redrawn page is still (.ui-still); a page drawn plainly keeps its entry animation', () => {
    const draw = (): void => { app.replaceChildren(new FakeNode('main')); };
    draw();
    const first = main();
    expect(first.has('ui-still')).toBe(false);
    stayPut(draw);
    expect(main()).not.toBe(first);
    expect(main().has('ui-still')).toBe(true);
    expect(first.has('ui-still')).toBe(false);
    draw();
    expect(main().has('ui-still')).toBe(false);
  });

  it('a page that comes back shorter for a while gets its scroll once it’s tall again (several frames)', async () => {
    app.replaceChildren(new FakeNode('main'));
    scrollY = 3000;
    stayPut(() => { app.replaceChildren(new FakeNode('main')); pageH = 1200; setTimeout(() => { pageH = PAGE_H; }, 30); });
    expect(scrollY).toBe(0);
    await wait(150);
    expect(scrollY).toBe(3000);
  });

  it('a page that stays shorter: on the last frame it goes as far as there is', async () => {
    app.replaceChildren(new FakeNode('main'));
    scrollY = 3000;
    stayPut(() => { app.replaceChildren(new FakeNode('main')); pageH = 1200; });
    for (let k = 0; k < 100 && scrollY !== 1200 - VIEW_H; k++) await wait(10);
    expect(scrollY).toBe(1200 - VIEW_H);
  });
});

describe('the commissioner’s rulebook (League setup, the hub’s League rules, the League section’s Rules tab)', () => {
  const mount = (state: FranchiseState): void => {
    const draw = (): void => app.replaceChildren(rulesTab({
      state: () => state, busy: () => false, onConfirm: async () => {}, redraw: draw,
      review: (kids, back) => { app.replaceChildren(...(kids as unknown as FakeNode[]), new FakeNode('button', 'Back to the rules')); backFromReview = back; },
    }) as unknown as FakeNode);
    draw();
  };
  let backFromReview: (() => void) | null = null;

  it('picking a choice far down the page keeps the page where it is and focus on the choice', () => {
    mount(startFranchise(7, 'post_draft'));
    const choices = app.querySelectorAll('.lg-choice').filter((b) => b.attrs['aria-pressed'] === 'false');
    const pick = choices[Math.floor(choices.length * 0.7)]!, label = pick.textContent, at = buttons().indexOf(pick);
    scrollY = 2600;
    pick.focus();
    pick.click();
    expect(scrollY).toBe(2600);
    expect(active).not.toBe(pick); // a new page: the same control, redrawn
    expect(active?.textContent).toBe(label);
    expect(buttons().indexOf(active!)).toBe(at);
    expect(active?.attrs['aria-pressed']).toBe('true');
    // The review bar is up; Clear stays put too.
    scrollY = 1400;
    named('Clear')[0]!.click();
    expect(scrollY).toBe(1400);
    expect(named('Clear')).toEqual([]);
    expect(app.querySelectorAll('.lg-rule').some((r) => r.has('pending'))).toBe(false);
  });

  it('Pick the standard rules stays put; back from the review (Not yet) lands where the rules were left', () => {
    mount(startFranchise(7, 'post_draft'));
    scrollY = 300;
    named('Pick the standard rules')[0]!.click();
    expect(scrollY).toBe(300);
    const off = app.querySelectorAll('.lg-choice').filter((b) => b.attrs['aria-pressed'] === 'false');
    off[off.length - 1]!.click();
    scrollY = 3100;
    buttons().find((b) => b.textContent.startsWith('Review '))!.click();
    expect(scrollY).toBe(0);
    named('Not yet')[0]!.click();
    expect(scrollY).toBe(3100);
    expect(backFromReview).not.toBeNull();
  });
  it('Confirm still goes to the top, where the Saved line is', async () => {
    jumps = false; // a browser that holds the scroll on a redraw: the top is Confirm's own doing
    let confirmed = false;
    const state = startFranchise(7, 'post_draft');
    const draw = (): void => app.replaceChildren(rulesTab({
      state: () => state, busy: () => false, onConfirm: async () => { confirmed = true; }, redraw: draw,
      review: (kids) => app.replaceChildren(...(kids as unknown as FakeNode[])),
    }) as unknown as FakeNode);
    draw();
    named('Clear')[0]?.click(); // picks left from the tests above (they're kept while the section is open)
    const off = app.querySelectorAll('.lg-choice').filter((b) => b.attrs['aria-pressed'] === 'false');
    scrollY = 2400;
    off[off.length - 1]!.click();
    expect(scrollY).toBe(2400);
    buttons().find((b) => b.textContent.startsWith('Review '))!.click();
    named('Confirm')[0]!.click();
    await wait(10);
    expect(confirmed).toBe(true);
    expect(scrollY).toBe(0);
    expect(app.querySelectorAll('.lg-said')[0]?.textContent).toMatch(/^Saved\./);
  });
});

describe('the Sandbox’s tabs (League rules in a league, the title screen’s Sandbox)', () => {
  it('Presets: Use this far down keeps the scroll and focus on the same card’s button; a tab switch still goes to the top', () => {
    mountSandbox(app as unknown as HTMLElement, { onBack: () => {} });
    expect(main().has('ui-still')).toBe(false);
    const uses = named('Use this'), k = uses.length - 1;
    scrollY = 3300;
    uses[k]!.focus();
    uses[k]!.click();
    expect(scrollY).toBe(3300);
    expect(active).toBe(named('Use this')[k]);
    named('Standard rules')[0]?.click();
    expect(scrollY).toBe(3300);
    app.querySelectorAll('.ui-tab').find((t) => t.textContent === 'Physics')!.click();
    expect(scrollY).toBe(0);
    expect(main().has('ui-still')).toBe(false);
  });

  it('House rules: adding a rule keeps the scroll, and focus stays on Add a house rule (now below the new card)', () => {
    mountSandbox(app as unknown as HTMLElement, { onBack: () => {}, tab: 'rules' });
    scrollY = 900;
    const add = named('Add a house rule')[0]!, at = buttons().indexOf(add);
    add.focus();
    add.click();
    expect(scrollY).toBe(900);
    expect(active?.textContent).toBe('Add a house rule');
    expect(buttons().indexOf(active!)).toBeGreaterThan(at);
  });
  it('House rules: Delete keeps the scroll and puts focus on Add a house rule, never the next rule’s Delete', () => {
    mountSandbox(app as unknown as HTMLElement, { onBack: () => {}, tab: 'rules' });
    named('Add a house rule')[0]!.click();
    named('Add a house rule')[0]!.click();
    expect(named('Delete')).toHaveLength(2);
    scrollY = 700;
    const del = named('Delete')[0]!;
    del.focus();
    del.click();
    expect(scrollY).toBe(700);
    expect(named('Delete')).toHaveLength(1);
    expect(active?.textContent).toBe('Add a house rule');
  });

  it('Apply that finishes after the person left redraws nothing', async () => {
    let finish = (): void => {};
    const state = startFranchise(7, 'pre_draft');
    mountSandbox(app as unknown as HTMLElement, {
      state: () => state, onBack: () => {},
      setup: { apply: () => new Promise<void>((ok) => { finish = ok; }), rulebook: { state: () => state, onConfirm: async () => {} } },
    });
    named('Use this')[0]!.click();
    const apply = named('Apply from season 1')[0]!;
    expect(apply.disabled).toBe(false);
    apply.click();
    const elsewhere = new FakeNode('main', 'somewhere else');
    app.replaceChildren(elsewhere);
    finish();
    await wait(10);
    expect(main()).toBe(elsewhere);
  });
});
