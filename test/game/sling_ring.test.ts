import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTROLS, pullYards, slingRelease, slingSpot } from '../../src/game/controls';
import { DEFAULT_SLING_RING, pullFractionFor, ringGeometry, ringPull } from '../../src/game/sling_ring';

const T = DEFAULT_CONTROLS.touch;
const S = T.sling;

describe('the slingshot ring', () => {
  it('its marks sit where the real pull curve throws those yards; the dead zone is the curve\'s', () => {
    const g = ringGeometry({ x: 195, y: 500 }, 390, 844, T);
    expect(g.marks.length).toBeGreaterThan(0);
    for (const m of g.marks) expect(pullYards(m.r / g.radiusPx, S.curve)).toBeCloseTo(m.yds, 6);
    expect(g.deadPx).toBeCloseTo(S.curve.dead * g.radiusPx, 9);
    expect(pullFractionFor(0, S.curve)).toBe(S.curve.dead);
    expect(pullFractionFor(S.curve.maxYds * 2, S.curve)).toBe(1);
    // Only marks a full pull reaches.
    expect(g.marks.every((m) => m.yds < S.curve.maxYds)).toBe(true);
  });

  it('is the pull scaled to fit the phone, portrait and sideways, and stays on the screen', () => {
    for (const [w, h] of [[390, 844], [844, 390]] as const) {
      const g = ringGeometry({ x: 5, y: h - 2 }, w, h, T);
      expect(g.radiusPx).toBeLessThanOrEqual(DEFAULT_SLING_RING.maxShortShare * Math.min(w, h) + 1e-9);
      expect(g.radiusPx).toBeLessThanOrEqual(S.fullPullPx);
      expect(g.scale).toBeCloseTo(g.radiusPx / S.fullPullPx, 12);
      expect(g.centre.x - g.radiusPx).toBeGreaterThanOrEqual(DEFAULT_SLING_RING.marginPx - 1e-9);
      expect(g.centre.y + g.radiusPx).toBeLessThanOrEqual(h - DEFAULT_SLING_RING.marginPx + 1e-9);
    }
    // In the middle of the screen it's centred on the QB exactly.
    expect(ringGeometry({ x: 195, y: 420 }, 390, 844, T).centre).toEqual({ x: 195, y: 420 });
    // A big screen shows the pull at its own size.
    expect(ringGeometry({ x: 1000, y: 800 }, 2000, 1600, T).scale).toBe(1);
  });

  it('the band follows the pull, held to the rim, and reads the same yards and style the release will throw', () => {
    const g = ringGeometry({ x: 195, y: 420 }, 390, 844, T);
    const pull = { x: 30, y: 90 };
    const len = Math.hypot(pull.x, pull.y);
    const settled = [{ x: 30, y: 90, at: 1000 }, { x: 30, y: 90, at: 1050 }];
    const p = ringPull(pull, g, T, settled, 1060);
    expect(Math.hypot(p.tip.x, p.tip.y)).toBeCloseTo((len / S.fullPullPx) * g.radiusPx, 9);
    expect(p.tip.y / p.tip.x).toBeCloseTo(pull.y / pull.x, 9);
    // The yards are the throw's: slingSpot's distance from the QB.
    const spot = slingSpot({ x: 0, y: 0 }, pull, T)!;
    expect(p.yds).toBeCloseTo(Math.hypot(spot.x, spot.y), 9);
    expect(p.style).toBe(slingRelease(settled, 1060, T).style);
    expect(p.style).toBe('touch');
    const flicking = [{ x: 0, y: 20, at: 1000 }, { x: 30, y: 90, at: 1050 }];
    expect(ringPull(pull, g, T, flicking, 1060).style).toBe('bullet');
    // Past a full pull: at the rim, full.
    const far = ringPull({ x: 0, y: S.fullPullPx * 2 }, g, T, settled, 1060);
    expect(far.full).toBe(true);
    expect(Math.hypot(far.tip.x, far.tip.y)).toBeCloseTo(g.radiusPx, 9);
    expect(far.yds).toBeCloseTo(S.curve.maxYds, 9);
    // In the dead zone: no throw, no style.
    const dead = ringPull({ x: 0, y: S.fullPullPx * S.curve.dead * 0.5 }, g, T, settled, 1060);
    expect(dead.yds).toBe(0);
    expect(dead.style).toBeNull();
  });
});
