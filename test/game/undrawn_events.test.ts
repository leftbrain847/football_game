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
  it('a throw in a tick the frame skipped still reaches the figures, once', async () => {
    await live(390, 844, 700);
    const h = hooks as unknown as { send: (i: PlayerInput) => void; ff: (n: number) => void; play: () => { disks: { id: string; role: string }[]; events: SimEvent[] } };
    rec.drawn.length = 0;
    h.send({ type: 'throw', receiverId: h.play().disks.find((d) => d.role === 'WR')!.id });
    // Three ticks before the next frame, the throw in the first.
    h.ff(3);
    expect(h.play().events.some((e) => e.type === 'throw')).toBe(false);
    await wait(200);
    const ticks = new Set(rec.drawn.filter((v) => v.events.some((e) => e.type === 'throw')).map((v) => v.tick));
    expect(ticks.size).toBe(1);
  });
});
