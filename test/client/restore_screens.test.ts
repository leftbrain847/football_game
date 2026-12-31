/**
 * A Back's scroll restore ends with the screen it was started for (src/client/nav/keep.ts: `returnTo` keeps it as the
 * screen's restore, `render` ends it when the screen is left). Before, the hub and the League screen dropped
 * `returnTo`'s cancel, so leaving mid-restore let it scroll the next screen for up to 90 frames. The real hub and League
 * screen on a small stand-in DOM (no DOM library in the tests), frames run by hand.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { showHub } from '../../src/client/franchise/hub';
import { openLeague } from '../../src/client/league/screen';
import { render } from '../../src/client/ui';
import { toggleFollow } from '../../src/franchise';
import { mine } from './sim_fixtures';

const VIEW_H = 844;
let scrollY = 0, pageH = 5000;
let frames: (() => void)[] = [];
/** The window listeners a restore holds (it listens in the capture phase for the user's first move). */
const listeners = new Set<string>();
const capture = (o: unknown): boolean => o === true || (!!o && typeof o === 'object' && (o as { capture?: boolean }).capture === true);

class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = '';
  id = '';
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  value = ''; type = ''; title = ''; checked = false; disabled = false; hidden = false;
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
  prepend(...cs: FakeNode[]): void { for (const c of cs) c.parent = this; this.children.unshift(...cs); }
  remove(): void { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  replaceChildren(...cs: FakeNode[]): void {
    for (const c of this.children) c.parent = null;
    this.own = null; this.children = [];
    for (const c of cs) this.appendChild(c);
    // A new screen lands at the top (as the browser does when #app is redrawn shorter, or the screen scrolls there).
    if (this.id === 'app') scrollY = 0;
  }
  setAttribute(k: string, v: string): void { this.attrs[k] = v; }
  getAttribute(k: string): string | null { return this.attrs[k] ?? null; }
  removeAttribute(k: string): void { delete this.attrs[k]; }
  addEventListener(t: string, f: (e: unknown) => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  removeEventListener(): void {}
  click(): void { for (let n: FakeNode | null = this; n; n = n.parent) for (const f of n.on.get('click') ?? []) f({ stopPropagation: () => {}, preventDefault: () => {} }); }
  focus(): void {}
  getBoundingClientRect(): { top: number; left: number; width: number; height: number } { return { top: 0, left: 0, width: 0, height: 0 }; }
  scrollIntoView(): void {}
  contains(n: unknown): boolean { return this.all().includes(n as FakeNode); }
  classList = {
    add: (...cs: string[]): void => { for (const c of cs) if (!this.has(c)) this.className = `${this.className} ${c}`.trim(); },
    remove: (c: string): void => { this.className = this.className.split(' ').filter((x) => x !== c).join(' '); },
    toggle: (c: string, on?: boolean): void => { if (on ?? !this.has(c)) this.classList.add(c); else this.classList.remove(c); },
    contains: (c: string): boolean => this.has(c),
  };
  has(c: string): boolean { return this.className.split(' ').includes(c); }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelectorAll(sel: string): FakeNode[] {
    const one = (n: FakeNode, s: string): boolean => s.startsWith('.') ? n.has(s.slice(1)) : s.startsWith('#') ? n.id === s.slice(1)
      : s === '[data-vs]' ? n.dataset['vs'] !== undefined : n.tagName === s;
    const list = sel.split(',').map((s) => s.trim());
    return this.all().slice(1).filter((n) => list.some((s) => one(n, s.split('>').pop()!.trim())));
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
  g['document'] = Object.assign(doc, {
    createElement: (t: string) => new FakeNode(t), createElementNS: (_ns: string, t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t),
    getElementById: (id: string) => doc.all().find((n) => n.id === id) ?? null,
    body, documentElement: { get scrollHeight() { return pageH; } }, activeElement: body,
  });
  g['window'] = {
    get scrollY() { return scrollY; }, innerHeight: VIEW_H, innerWidth: 390,
    scrollTo: (_x: number, y: number) => { scrollY = Math.max(0, Math.min(pageH - VIEW_H, y)); },
    addEventListener: (t: string, _f: unknown, o?: unknown) => { if (capture(o)) listeners.add(t); },
    removeEventListener: (t: string, _f: unknown, o?: unknown) => { if (capture(o)) listeners.delete(t); },
    setTimeout, clearTimeout, localStorage: undefined, matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  };
  g['requestAnimationFrame'] = (f: () => void): number => frames.push(f);
  // The team logo's SVG namespace is read from the HTML parser (src/client/teams/svg.ts).
  g['DOMParser'] = class { parseFromString(): unknown { return { body: { firstElementChild: { namespaceURI: 'svg' } } }; } };
});
afterAll(() => { g['document'] = had.document; g['window'] = had.window; g['requestAnimationFrame'] = had.requestAnimationFrame; g['DOMParser'] = had.DOMParser; });
beforeEach(() => { render(new FakeNode('main') as unknown as Node); app.replaceChildren(); frames = []; listeners.clear(); scrollY = 0; pageH = 5000; });

/** Run every frame queued so far (each may queue the next). */
const runFrames = (n = 200): void => { for (let k = 0; k < n && frames.length; k++) { const now = frames; frames = []; for (const f of now) f(); } };
const button = (text: string): FakeNode => {
  const b = app.querySelectorAll('button').find((n) => n.textContent === text || n.getAttribute('aria-label') === text || n.querySelector('.ui-tile-title')?.textContent === text);
  if (!b) throw new Error(`no button "${text}" in ${app.querySelectorAll('button').map((n) => n.textContent).join(' | ')}`);
  return b;
};
const screenTitle = (): string => app.querySelector('h1')?.textContent ?? '';

/**
 * Leave a screen from `from` with the window scrolled to 1800, come Back while the redrawn page is still too short to
 * take it (the restore keeps trying once a frame), then leave again with `leave`. Returns what the restore did after.
 */
function leaveMidRestore(open: () => void, away: string, back: string, leave: () => void): { running: boolean; afterLeave: number } {
  open();
  scrollY = 1800;
  button(away).click();
  pageH = 1000;
  button(back).click();
  const running = listeners.size === 4 && frames.length > 0;
  leave();
  const landed = scrollY;
  pageH = 5000;
  runFrames();
  return { running, afterLeave: scrollY - landed };
}

describe('leaving a screen mid-restore cancels the restore', () => {
  it('the control: staying on the hub, its restore runs to its end and puts the scroll back', () => {
    const r = leaveMidRestore(() => showHub(mine(), null, { onBack: () => {}, onExport: () => {} }), 'Exhibition', 'Back to the hub', () => {});
    expect(r.running).toBe(true);
    expect(scrollY).toBe(1800);
    expect(listeners.size).toBe(0);
  });

  it('the hub: Back from Exhibition, then Exhibition again before the hub took its scroll', () => {
    const r = leaveMidRestore(() => showHub(mine(), null, { onBack: () => {}, onExport: () => {} }), 'Exhibition', 'Back to the hub', () => button('Exhibition').click());
    expect(r.running).toBe(true);
    expect(screenTitle()).not.toBe('');
    expect(listeners.size).toBe(0);
    // The Exhibition page is never scrolled by the hub's restore.
    expect(r.afterLeave).toBe(0);
  });

  it('the League screen: Back from Go back in time, then out of the League before it took', () => {
    const state = mine();
    /** A plain screen standing in for the host's (its title, and a Back button when it has a way back). */
    const plain = (title: string, back?: () => void): void => {
      const m = new FakeNode('main');
      m.appendChild(new FakeNode('h1', title));
      if (back) m.appendChild(new FakeNode('button', 'Back')).addEventListener('click', back);
      render(m as unknown as Node);
    };
    const r = leaveMidRestore(() => openLeague({
      state: () => state, onChange: async () => {}, backLabel: 'the hub', openPlayer: () => {},
      onBack: () => plain('Hub'),
      rewind: (_season, back) => plain('Go back in time', back),
      sim: { world: 'test', state: () => state, save: async () => {}, open: () => {} } as never,
    }), '⟲ Go back in time', 'Back', () => button('Back to the hub').click());
    expect(r.running).toBe(true);
    expect(screenTitle()).toBe('Hub');
    expect(listeners.size).toBe(0);
    expect(r.afterLeave).toBe(0);
  });
});

describe('a screen opened from far down another starts at its top', () => {
  /** The scrolls to the top asked for while `go` runs (the stand-in page tops itself on a redraw; a browser doesn't). */
  const tops = (go: () => void): number => {
    const w = g['window'] as { scrollTo: (x: number, y: number) => void }, real = w.scrollTo;
    let n = 0;
    w.scrollTo = (x, y) => { if (y === 0) n++; real(x, y); };
    try { go(); } finally { w.scrollTo = real; }
    return n;
  };

  it('a followed player, from the bottom of Team', () => {
    const s = mine(), id = s.rosters[s.userTeamId!]!.active[0]!, p = s.players[id]!;
    showHub(toggleFollow(s, id), null, { onBack: () => {}, onExport: () => {} });
    const row = app.querySelectorAll('button').find((n) => n.textContent.includes(p.lastName))!;
    expect(tops(() => row.click())).toBe(1);
    expect(screenTitle()).toContain(p.lastName);
  });

  it('the League tab', () => {
    const s = mine();
    expect(tops(() => openLeague({
      state: () => s, onChange: async () => {}, backLabel: 'the hub', openPlayer: () => {}, onBack: () => {},
      sim: { world: 'test', state: () => s, save: async () => {}, open: () => {} } as never,
    }))).toBe(1);
  });
});
