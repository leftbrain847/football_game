import { describe, expect, it } from 'vitest';
import { createPlay, renderView, resolveConfig, step, DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { DEFAULT_DEAD_BOUNCE, deadBounce } from '../../../src/game/next/bl_bounce';

describe('an incomplete pass bounces on (drawing only)', () => {
  it('starts where it fell, never goes underground, never jumps, and lies still', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const at = deadBounce({ x: 6, y: 20 }, seed);
      let was = at(0);
      expect([was.dx, was.dy, was.height]).toEqual([0, 0, 0]);
      for (let t = 0.02; t <= 5; t += 0.02) {
        const p = at(t);
        expect(p.height).toBeGreaterThanOrEqual(0);
        expect(Math.hypot(p.dx - was.dx, p.dy - was.dy)).toBeLessThan(0.02 * DEFAULT_DEAD_BOUNCE.maxYps + 1e-6);
        was = p;
      }
      const S = DEFAULT_DEAD_BOUNCE.maxS, a = at(S - 0.1), b = at(S);
      expect(Math.hypot(b.dx - a.dx, b.dy - a.dy) / 0.1).toBeLessThan(1.6);
      expect(at(DEFAULT_DEAD_BOUNCE.maxS + 1).moving).toBe(false);
      expect(Math.hypot(was.dx, was.dy)).toBeLessThan(10);
    }
  });
  it('is the same for a seed and different between seeds', () => {
    expect(deadBounce({ x: 1, y: 18 }, 7)(1)).toEqual(deadBounce({ x: 1, y: 18 }, 7)(1));
    expect(deadBounce({ x: 1, y: 18 }, 7)(1)).not.toEqual(deadBounce({ x: 1, y: 18 }, 8)(1));
  });
  it('is asked for only on an incomplete pass with the feature on, and changes no result', () => {
    const off = resolveConfig(DEFAULT_GAME_CONFIG), on = resolveConfig(DEFAULT_GAME_CONFIG, { next: { bl: { enabled: true } } });
    let lively = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const end = (cfg: typeof on) => {
        let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'snap' }], cfg);
        while (s.phase !== 'resolved') s = step(s, [], cfg);
        return s;
      };
      const a = end(off), b = end(on);
      if (a.result!.kind !== 'noContest' && a.result!.kind !== 'tipped') continue;
      expect(b).toEqual(a);
      expect(renderView(a, off).ball.lively).toBeUndefined();
      if (a.result!.reason !== 'arrival') continue;
      expect(renderView(b, on).ball.lively).toBe(true);
      lively++;
    }
    expect(lively).toBeGreaterThan(3);
  });
});
