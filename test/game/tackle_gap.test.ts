/**
 * The tackle gap (J, 2026-12-07: "too much of a gap at times" between a tackle in the sim and the drawn hit; "it's tough
 * since the interaction drives animation"). The sim tackles at reach (both bodies + its arm, about 1.65–1.9 yd center to
 * center), so the drawing closes it: a defender closing on the carrier leans in (`lean`), the tackler's lunge is short
 * (`lungeMaxS`), and a broken tackle's or truck's man keeps his place on the carrier until the hands land (`track`; the
 * truck's knock starts there). Measured on a logged league game drawn as the screen draws it (`tackle_gap_measure.ts`).
 * Main before: tackles drawn 0.69 yd (p50) / 0.99 (p90) apart past the pair's spacing when they fired, 0.51 yd (p90)
 * 100 ms later, hands landing 0.49 s (p90) after the sim's tackle; a broken tackle's hands 0.28 / 0.46 yd short.
 */
import { describe, expect, it } from 'vitest';
import { closingOf, DEFAULT_CONTACT_TIMING as T, leanOf } from '../../src/game';
import { measureTackleGap } from './tackle_gap_measure';

describe('the lean before the hit', () => {
  const L = T.lean;
  it('nothing out of range or when not closing; most at the reach; never inside the pair spacing', () => {
    expect(leanOf(L.fromYds + 0.01, 6, L)).toBe(0);
    expect(leanOf(2, 0, L)).toBe(0);
    expect(leanOf(2, -3, L)).toBe(0);
    expect(leanOf(L.toYds, 6, L)).toBeCloseTo(Math.min(L.maxYds, L.toYds - L.spacingYds));
    for (let d = 0.5; d < L.fromYds; d += 0.05) {
      const l = leanOf(d, 6, L);
      expect(l).toBeGreaterThanOrEqual(0);
      expect(l).toBeLessThanOrEqual(L.maxYds);
      expect(d - l).toBeGreaterThanOrEqual(Math.min(d, L.spacingYds) - 1e-9);
    }
  });
  it('closing speed: toward him less his speed away', () => {
    const t = { pos: { x: 0, y: 0 }, vel: { x: 0, y: 5 } }, c = { pos: { x: 0, y: 2 }, vel: { x: 0, y: 3 } };
    expect(closingOf(t, c)).toBeCloseTo(2);
  });
});

describe('logged league snaps: drawn tacklers connect', () => {
  it('a tackle is drawn nearly together when it fires, together within 0.2 s; the hands of broken tackles and trucks land on him', () => {
    const m = measureTackleGap(1);
    const tk = m.tackle!;
    expect(tk.hits).toBeGreaterThan(50);
    expect(tk.atFire.p50).toBeLessThan(0.25);
    expect(tk.at100ms.p90).toBeLessThan(0.2);
    expect(tk.at200ms.max).toBeLessThan(0.05);
    expect(tk.contactS.p90).toBeLessThan(0.32);
    for (const k of ['broken', 'truck']) {
      expect(m[k]!.hits).toBeGreaterThan(3);
      expect(m[k]!.atContact.max).toBeLessThan(0.05);
    }
  }, 120_000);
});
