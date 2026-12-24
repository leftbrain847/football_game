/** One-off events of ticks no frame drew (src/game/undrawn_events.ts): kept for the next drawn view, on the real game screen too. */
import { afterEach, describe, expect, it } from 'vitest';
import { hooks, live, rec, stop, wait } from './tap_screen_harness';
import { UndrawnEvents } from '../../src/game/undrawn_events';
import type { PlayerInput, SimEvent } from '../../engine/src';

const ev = (timeMs: number): SimEvent => ({ type: 'snap', timeMs });
const view = (...events: SimEvent[]) => ({ events });

describe('events of ticks not drawn', () => {
  it('a tick a frame: every view is exactly what it was', () => {
    const u = new UndrawnEvents();
    for (const v of [view(ev(1)), view(), view(ev(2), ev(3))]) {
      expect(u.add(v)).toBe(v);
      u.clear();
    }
  });
  it('a late frame draws every tick’s events once, in order', () => {
    const u = new UndrawnEvents();
    u.add(view(ev(1)));
    u.add(view());
    expect(u.add(view(ev(2), ev(3))).events).toEqual([ev(1), ev(2), ev(3)]);
    u.clear();
    expect(u.add(view(ev(4))).events).toEqual([ev(4)]);
  });
  it('switched off, the earlier ticks are lost, as before', () => {
    const u = new UndrawnEvents({ keep: false });
    u.add(view(ev(1)));
    expect(u.add(view(ev(2))).events).toEqual([ev(2)]);
  });
});

describe('on the game screen', () => {
  afterEach(stop);
  it('a catch or a hit in a tick the frame skipped still reaches the figures, once', async () => {
    await live(390, 844, 700);
    const h = hooks as unknown as { send: (i: PlayerInput) => void; ff: (n: number) => void; play: () => { disks: { id: string; role: string }[]; events: SimEvent[] } };
    h.send({ type: 'throw', receiverId: h.play().disks.find((d) => d.role === 'WR')!.id });
    const seen = (type: string) => new Set(rec.drawn.filter((v) => v.events.some((e) => e.type === type)).map((v) => v.tick)).size;
    // Tick to the ball's arrival with a frame between, then three ticks with none.
    for (let i = 0; i < 80 && !h.play().events.some((e) => e.type === 'catch' || e.type === 'incomplete' || e.type === 'interception'); i++) {
      rec.drawn.length = 0;
      h.ff(1);
      if (h.play().events.length === 0) await wait(20);
    }
    const came = h.play().events.find((e) => e.type === 'catch' || e.type === 'incomplete' || e.type === 'interception')!;
    expect(came).toBeDefined();
    expect(seen(came.type)).toBe(0);
    h.ff(2);
    await wait(200);
    expect(seen(came.type)).toBe(1);
  });
  it('nothing is carried into the next snap', async () => {
    await live(390, 844, 300);
    const h = hooks as unknown as { ff: (n: number) => void; send: (i: PlayerInput) => void; stage: () => { kind: string }; play: () => { phase: string } };
    h.send({ type: 'throwAway' });
    h.ff(3);
    expect(h.play().phase).toBe('resolved');
    await wait(6000);
    rec.drawn.length = 0;
    await wait(100);
    expect(rec.drawn.length).toBeGreaterThan(0);
    expect(rec.drawn.flatMap((v) => v.events)).toEqual([]);
  });
});
