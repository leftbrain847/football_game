/** The top play: what makes one (src/game/presentation/top_play.ts), and showing it from the final card and the half's report (../tap_screen_harness.ts). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlayState, SimEvent } from '../../../engine/src';
import type { GameState } from '../../../src/game';
import { DEFAULT_QUICK_REPLAY } from '../../../src/game/presentation/quick_replay';
import { DEFAULT_TOP_PLAY as C, topPlayScore, type TopPlayFacts } from '../../../src/game/presentation/top_play';
import { hooks, key, lineUp, press, rec, wait } from '../tap_screen_harness';
import { NEXT_FEATURES } from '../../../src/game/next';

/** Every other lane's feature, off: only this lane's is switched here. */
const others = NEXT_FEATURES.map((f) => f.id);

describe('what makes one', () => {
  const f = (o: Partial<TopPlayFacts> = {}): TopPlayFacts => ({ outcome: 'continue', yards: 5, events: [], leftS: null, margin: 0, ...o });
  it('a score over a gain, a long score over a short one, a turnover for itself', () => {
    expect(topPlayScore(f({ outcome: 'touchdown', yards: 3 }))).toBeGreaterThan(topPlayScore(f({ yards: 25 })));
    expect(topPlayScore(f({ outcome: 'touchdown', yards: 60 }))).toBeGreaterThan(topPlayScore(f({ outcome: 'touchdown', yards: 3 })));
    expect(topPlayScore(f({ outcome: 'interception', yards: 40 }))).toBe(C.turnover);
    expect(topPlayScore(f())).toBeLessThan(C.min);
  });
  it('men beaten add to it; a close finish does, a rout does not', () => {
    const broke: SimEvent = { type: 'brokenTackle', defenderId: 'd1', timeMs: 1 };
    expect(topPlayScore(f({ events: [broke] })) - topPlayScore(f())).toBe(C.beaten);
    const late = { outcome: 'touchdown', yards: 10, leftS: 30 } as const;
    expect(topPlayScore(f({ ...late, margin: 4 }))).toBeCloseTo(topPlayScore(f({ ...late, leftS: 900 })) * C.close);
    expect(topPlayScore(f({ ...late, margin: 20 }))).toBe(topPlayScore(f({ ...late, leftS: 900 })));
  });
});

describe('on the screen', () => {
  type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string } };
  type El = { className?: string; textContent?: string; children?: El[]; listeners?: Map<string, ((e: unknown) => void)[]> };
  const h = () => hooks as unknown as H, keptMin = C.min, kept = { ...DEFAULT_QUICK_REPLAY };
  const find = (es: El[], cls: string): El | undefined => { for (const e of es) { if (typeof e?.className !== 'string') continue; const g = e.className.split(' ').includes(cls) ? e : find(e.children ?? [], cls); if (g) return g; } return undefined; };
  const up = (cls: string) => find(rec.controls as El[], cls);
  const press1 = (cls: string) => up(cls)!.listeners!.get('click')![0]!({ stopPropagation: () => {} });
  const cam = () => (rec.camera as { position: { y: number } }).position.y;
  beforeEach(() => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    C.min = 0.01;
    // No replay of its own after the whistle: only the top play's here.
    Object.assign(DEFAULT_QUICK_REPLAY, { runYds: 999, passYds: 999, beaten: 99 });
  });
  afterEach(() => { C.min = keptMin; Object.assign(DEFAULT_QUICK_REPLAY, kept); });
  /** One run (the first seed that gains), the last snap of `quarter`, on past its whistle. */
  async function lastSnapOf(quarter: number, on = true): Promise<void> {
    localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on, off: others }));
    for (let seed = 7; seed < 20; seed++) {
      await lineUp(390, 844, 'run', { clocked: true, seed });
      const g = h().game();
      Object.assign(g.clock!, { quarter, secondsLeft: 1 });
      g.series.score[0] = 7;
      key(' ');
      for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
      await wait(5000);
      if ((h().game().series.last?.yards ?? 0) > 0) return;
    }
    throw new Error('no gain');
  }

  it('the final card offers it, plays it, and comes back; a tap skips it', async () => {
    await lastSnapOf(4);
    // The fourth quarter's report comes first.
    press1('qr-go');
    expect(h().stage().kind).toBe('final');
    const game = JSON.stringify(h().game());
    press1('top-play');
    expect(!!up('final')).toBe(false);
    await wait(kept.coverMs + 300);
    expect(cam()).toBeLessThan(12);
    await wait(kept.maxMs + 2000);
    expect(!!up('final')).toBe(true);
    expect(cam()).toBeGreaterThan(12);
    press1('top-play');
    await wait(kept.coverMs + 300);
    // Not on the press (the card coming back would take the tap's click): on the click.
    press({ x: 195, y: 300 }).up();
    await wait(40);
    expect(!!up('final')).toBe(false);
    const pad = rec.pad as { listeners: Map<string, ((e: unknown) => void)[]> };
    let stopped = false;
    for (const f of pad.listeners.get('click') ?? []) f({ target: null, stopPropagation: () => { stopped = true; } });
    await wait(40);
    expect([!!up('final'), stopped]).toEqual([true, true]);
    expect([h().stage().kind, JSON.stringify(h().game())]).toEqual(['final', game]);
  });
  it('it doesn’t end under a finger: the card comes back after the lift', async () => {
    await lastSnapOf(4);
    press1('qr-go');
    for (const onButton of [false, true]) {
      press1('top-play');
      await wait(kept.coverMs + 300);
      const finger = press({ x: 195, y: 300 }, { onButton });
      await wait(kept.maxMs + 4000);
      expect(!!up('final')).toBe(false);
      if (onButton) finger.cancel();
      else finger.up();
      await wait(kept.coverMs + 1000);
      expect(!!up('final')).toBe(true);
    }
    // A mouse let go off the page never says so: it holds nothing.
    press1('top-play');
    await wait(kept.coverMs + 300);
    press({ x: 195, y: 300 }, { type: 'mouse' });
    await wait(kept.maxMs + 4000);
    expect(!!up('final')).toBe(true);
  });
  it('a new game (Play again) has no top play until it has one', async () => {
    await lastSnapOf(4);
    press1('qr-go');
    expect(!!up('top-play')).toBe(true);
    find(find(rec.controls as El[], 'final-actions')!.children!, '')!.listeners!.get('click')![0]!({});
    await wait(1500);
    C.min = 9999;
    const g = h().game();
    expect(g.log).toEqual([]);
    Object.assign(g.clock!, { quarter: 2, secondsLeft: 1 });
    key('r');
    key('1');
    await wait(1000);
    key(' ');
    for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
    await wait(5000);
    expect([!!up('qr-card'), !!up('top-play')]).toEqual([true, false]);
  });
  it('the half’s report offers it and still goes on; off, neither card has it', async () => {
    await lastSnapOf(2);
    expect(!!up('qr-card')).toBe(true);
    press1('top-play');
    await wait(kept.coverMs + 300);
    expect(!!up('qr-card')).toBe(false);
    press1('next');
    expect(!!up('qr-card')).toBe(true);
    // The keys skip the replay, never the report behind it.
    for (const k of ['Escape', ' ', 'Enter']) {
      press1('top-play');
      await wait(kept.coverMs + 300);
      key(k);
      await wait(40);
      expect(!!up('qr-card')).toBe(true);
    }
    // A key held from the skip, and Enter on the button itself, leave the report up.
    key('Enter', false, { repeat: true });
    const Fake = HTMLElement as unknown as new () => { classList: { contains: (c: string) => boolean } }, button = new Fake();
    button.classList = { contains: (c) => c === 'top-play' };
    key('Enter', false, { target: button });
    await wait(1500);
    expect(!!up('qr-card')).toBe(true);
    press1('qr-go');
    await wait(1500);
    expect(['call', 'theirs']).toContain(h().stage().kind);
    (await import('../tap_screen_harness')).stop();
    await lastSnapOf(2, false);
    expect([!!up('qr-card'), !!up('top-play')]).toEqual([true, false]);
    // Off, a held key goes on as it always did.
    key('Enter', false, { repeat: true });
    await wait(1500);
    expect(!!up('qr-card')).toBe(false);
    (await import('../tap_screen_harness')).stop();
    await lastSnapOf(4, false);
    press1('qr-go');
    expect(!!up('final')).toBe(true);
    expect(!!up('top-play')).toBe(false);
  });
});
