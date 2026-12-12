/**
 * A Back's scroll restore (src/client/nav/keep.ts `restoreView`, started by the insight section's nav in
 * src/client/insight/shell.ts) ends with its page: the next go, swap or back, closing the section, or a hand-off to the
 * host's own pages cancels it. A cancelled restore removes its window listeners and never sets anything on the page
 * again; one still pending when the page itself is gone never runs. On a small stand-in DOM with frames run by hand.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { memorySource } from '../../src/league/insight';
import { keepScroll, restoreView } from '../../src/client/nav/keep';
import { mountSection, type InsightCtx, type Nav, type Route } from '../../src/client/insight/shell';

class FakeNode {
  children: FakeNode[] = [];
  className = '';
  textContent = '';
  dataset: Record<string, string> = {};
  scrollTop = 0; scrollLeft = 0; scrollHeight = 0; clientHeight = 100; scrollWidth = 0; clientWidth = 0;
  constructor(readonly tagName: string) {}
  appendChild(c: FakeNode): FakeNode { this.children.push(c); return c; }
  replaceChildren(...cs: FakeNode[]): void { this.children = cs; }
  setAttribute(): void {}
  addEventListener(): void {}
  getBoundingClientRect(): { top: number } { return { top: 0 } }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelectorAll(): FakeNode[] { return this.all().filter((n) => n.dataset['vs'] !== undefined); }
}

const g = globalThis as { document?: unknown; window?: unknown; requestAnimationFrame?: unknown };
const had = { document: g.document, window: g.window, raf: g.requestAnimationFrame };
let doc: FakeNode, frames: (() => void)[], listeners: Set<string>, added: number, removed: number;
/** Run every frame queued so far (each may queue the next), `n` rounds. */
const runFrames = (n = 100): void => { for (let k = 0; k < n && frames.length; k++) { const now = frames; frames = []; for (const f of now) f(); } };

beforeEach(() => {
  doc = new FakeNode('#document'); frames = []; listeners = new Set(); added = 0; removed = 0;
  g.document = { createElement: (t: string) => new FakeNode(t), createTextNode: (t: string) => Object.assign(new FakeNode('#text'), { textContent: t }), querySelectorAll: () => doc.querySelectorAll() };
  g.window = {
    addEventListener: (t: string) => { added++; listeners.add(t); },
    removeEventListener: (t: string) => { removed++; listeners.delete(t); },
  };
  g.requestAnimationFrame = (f: () => void): number => frames.push(f);
});
afterEach(() => { g.document = had.document; g.window = had.window; g.requestAnimationFrame = had.raf; });

/** A page with one scrolling box under the key 'box' (every page uses the same key, as the insight tables do). */
function boxPage(): { draw: (nav: Nav, r: Route) => HTMLElement; boxes: Map<string, FakeNode> } {
  const boxes = new Map<string, FakeNode>();
  const draw = (_nav: Nav, r: Route): HTMLElement => {
    const box = new FakeNode('div');
    boxes.set(r.k, box);
    return keepScroll(box as unknown as HTMLElement, 'box');
  };
  return { draw, boxes };
}

/** The host's hand-offs a page can take (each counts its calls in `handed`). */
function hostCtx(handed: string[]): Omit<InsightCtx, 'source'> {
  return {
    openPlayer: (id) => () => { handed.push(`player ${id}`); },
    openPlay: (id) => () => { handed.push(`play ${id}`); },
    rewindTo: (season) => { handed.push(`rewind ${season}`); },
    rebuild: (seasons) => { handed.push(`rebuild ${seasons.join(',')}`); },
  };
}

function mount(): { nav: Nav; boxes: Map<string, FakeNode>; closed: () => number; handed: string[] } {
  const root = new FakeNode('div');
  doc.replaceChildren(root);
  let closes = 0;
  const handed: string[] = [];
  const { draw, boxes } = boxPage();
  const nav = mountSection(root as unknown as HTMLElement, { source: memorySource({ almanac: null, logs: [] }), onBack: () => { closes++; }, ...hostCtx(handed) }, { k: 'story' }, draw);
  return { nav, boxes, closed: () => closes, handed };
}

/** Scroll the story page's box down, open another page, come Back: the restore waits for the box's content. */
function backWithRestoreRunning(): ReturnType<typeof mount> {
  const m = mount();
  const story = m.boxes.get('story')!;
  story.scrollHeight = 2000; story.scrollTop = 300;
  m.nav.go({ k: 'trends' });
  m.nav.back();
  // The redrawn box is still empty, so the restore keeps trying once a frame.
  expect(m.boxes.get('story')!.scrollTop).toBe(0);
  expect(frames.length).toBe(1);
  expect(listeners.size).toBe(4);
  return m;
}

describe('a Back restore ends with its page', () => {
  it('runs to its end when nothing moves (the control case)', () => {
    const m = backWithRestoreRunning();
    m.boxes.get('story')!.scrollHeight = 2000;
    runFrames();
    expect(m.boxes.get('story')!.scrollTop).toBe(300);
    expect(listeners.size).toBe(0);
    expect(removed).toBe(added);
  });

  it('a new page shown before it finishes cancels it: the new page is never scrolled by it', () => {
    const m = backWithRestoreRunning();
    m.nav.go({ k: 'explore' });
    const explore = m.boxes.get('explore')!;
    explore.scrollHeight = 2000;
    runFrames();
    expect(explore.scrollTop).toBe(0);
    expect(listeners.size).toBe(0);
    expect(removed).toBe(added);
  });

  it('a swap (a tab) cancels it too', () => {
    const m = backWithRestoreRunning();
    m.nav.swap({ k: 'explore' });
    m.boxes.get('explore')!.scrollHeight = 2000;
    runFrames();
    expect(m.boxes.get('explore')!.scrollTop).toBe(0);
    expect(listeners.size).toBe(0);
  });

  it('another Back cancels it before its own restore starts', () => {
    const m = mount();
    const story = m.boxes.get('story')!;
    story.scrollHeight = 2000; story.scrollTop = 300;
    m.nav.go({ k: 'trends' });
    const trends = m.boxes.get('trends')!;
    trends.scrollHeight = 2000; trends.scrollTop = 50;
    m.nav.go({ k: 'explore' });
    m.nav.back();
    expect(listeners.size).toBe(4);
    m.nav.back();
    // Only the story page's restore is left (one set of listeners), and it puts the story page back, not 50.
    expect(listeners.size).toBe(4);
    expect(added - removed).toBe(4);
    m.boxes.get('story')!.scrollHeight = 2000;
    runFrames();
    expect(m.boxes.get('story')!.scrollTop).toBe(300);
    expect(removed).toBe(added);
  });

  it('closing the section cancels it', () => {
    const m = backWithRestoreRunning();
    m.nav.back();
    expect(m.closed()).toBe(1);
    expect(listeners.size).toBe(0);
    const story = m.boxes.get('story')!;
    story.scrollHeight = 2000;
    runFrames();
    expect(story.scrollTop).toBe(0);
  });
});

describe('a hand-off to the host (a player\'s or a play\'s page, Rewind to here, Rebuild) cancels it', () => {
  const handOffs: [string, (nav: Nav) => void, string][] = [
    ['openPlayer', (nav) => nav.ctx.openPlayer!('p1')!(), 'player p1'],
    ['openPlay', (nav) => nav.ctx.openPlay!('x9')!(), 'play x9'],
    ['rewindTo', (nav) => nav.ctx.rewindTo!(2031), 'rewind 2031'],
    ['rebuild', (nav) => nav.ctx.rebuild!([2030, 2031]), 'rebuild 2030,2031'],
  ];
  for (const [name, take, said] of handOffs) {
    it(name, () => {
      const m = backWithRestoreRunning();
      take(m.nav);
      expect(m.handed).toEqual([said]);
      expect(listeners.size).toBe(0);
      expect(removed).toBe(added);
      // The host's page is on screen now; the section's old box filling up later is never scrolled.
      const story = m.boxes.get('story')!;
      story.scrollHeight = 2000;
      runFrames();
      expect(story.scrollTop).toBe(0);
    });
  }
  it('a hand-off the host can\'t take (null) is still null', () => {
    const root = new FakeNode('div');
    doc.replaceChildren(root);
    const nav = mountSection(root as unknown as HTMLElement, { source: memorySource({ almanac: null, logs: [] }), openPlayer: () => null, openPlay: () => null }, { k: 'story' }, boxPage().draw);
    expect(nav.ctx.openPlayer!('p1')).toBeNull();
    expect(nav.ctx.openPlay!('x9')).toBeNull();
  });
});

describe('restoreView\'s cancel', () => {
  it('removes its listeners at once, and its queued frame then does nothing', () => {
    const box = keepScroll(new FakeNode('div') as unknown as HTMLElement, 'box') as unknown as FakeNode;
    doc.replaceChildren(box);
    const cancel = restoreView({ parts: { box: { x: 0, y: 300 } } });
    expect(listeners.size).toBe(4);
    expect(frames.length).toBe(1);
    cancel();
    expect(listeners.size).toBe(0);
    expect(removed).toBe(4);
    box.scrollHeight = 2000;
    runFrames();
    expect(box.scrollTop).toBe(0);
    expect(frames.length).toBe(0);
    // Cancelling again is harmless.
    cancel();
    expect(listeners.size).toBe(0);
  });

  it('a restore still pending when the page goes (teardown) never runs, and never throws', () => {
    const box = keepScroll(new FakeNode('div') as unknown as HTMLElement, 'box') as unknown as FakeNode;
    doc.replaceChildren(box);
    restoreView({ parts: { box: { x: 0, y: 300 } } });
    expect(frames.length).toBe(1);
    box.scrollHeight = 2000;
    g.window = undefined; g.document = undefined;
    expect(() => runFrames()).not.toThrow();
    expect(box.scrollTop).toBe(0);
    expect(frames.length).toBe(0);
  });
});
