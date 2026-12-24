/** Lane AN: nobody slides in a live contact (contact_steps.ts), alone and over seeded plays. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTACT_NEXT } from '../../src/game/contact_next_config';
import { lungeIn, rootUnder, runBack } from '../../src/client/game/contact_steps';
import { DT, drawPlay, playViews } from './contact_blocks_drive';

const C = DEFAULT_CONTACT_NEXT.steps, at = (x: number, z = 0) => ({ x, z, heading: 0 });

describe('steps', () => {
  it('a lunge arrives on time when it can, and is never faster than the top lunge', () => {
    const run = (gap: number, landS: number) => {
      let p = at(0), t = 0, top = 0;
      while (t < landS - 1e-9) { const q = lungeIn(p, at(gap), landS - t, DT, C); top = Math.max(top, (q.x - p.x) / DT); p = q; t += DT; }
      return { left: gap - p.x, top };
    };
    expect(run(2, 0.2).left).toBeCloseTo(0, 6);
    expect(run(2.5, 0.2).top).toBeGreaterThan(C.landMps);
    const far = run(4, 0.2);
    expect(far.top).toBeLessThanOrEqual(C.landMaxMps + 1e-6);
    expect(far.left).toBeGreaterThan(0);
  });
  it('getting up, his body stays put: the root and the fading clip cancel', () => {
    const lay = at(0), rest = at(0.9);
    for (const s of [0, 0.05, 0.1, 0.15, 0.3]) {
      const w = Math.min(1, s / 0.15), root = rootUnder(lay, rest, s, 0.15);
      expect(root.x + (1 - w) * 0.9).toBeCloseTo(0.9, 9);
    }
  });
  it('he runs back a little faster than the sim, within a man’s pace, and stops when there', () => {
    expect((runBack(at(0), at(5), 0, DT, C)!.x) / DT).toBeCloseTo(C.minMps, 6);
    expect((runBack(at(0), at(5), 6, DT, C)!.x) / DT).toBeCloseTo(8.5, 6);
    expect((runBack(at(0), at(5), 20, DT, C)!.x) / DT).toBeCloseTo(C.topMps, 6);
    expect(runBack(at(0), at(0.05), 0, DT, C)).toBeNull();
    expect(runBack(at(0), at(5), 6, 0, C)).toEqual(at(0));
  });
});

describe('seeded plays', () => {
  it('a beaten tackler is never drawn faster than a man; today he is', () => {
    const kinds = ['broken', 'truck', 'shoved', 'miss'], count = { on: 0, off: 0, seen: 0 };
    for (const views of playViews(2))
      for (const on of [true, false]) {
        const last = new Map<string, { x: number; z: number }>();
        drawPlay(views, on, (f) => {
          const now = new Set(f.playing.filter((r) => kinds.includes(r.kind)).flatMap((r) => r.held));
          for (const id of f.sim.keys()) {
            const d = f.drawn.get(id)!, w = last.get(id);
            last.set(id, { x: d.x, z: d.z });
            if (!w || !now.has(id)) continue;
            if (on) count.seen++;
            if (Math.hypot(d.x - w.x, d.z - w.z) / DT > C.landMaxMps + 0.01) count[on ? 'on' : 'off']++;
          }
        }, 1);
      }
    expect(count.seen).toBeGreaterThan(500);
    expect(count.on).toBe(0);
    expect(count.off).toBeGreaterThan(20);
  }, 300_000);
});
