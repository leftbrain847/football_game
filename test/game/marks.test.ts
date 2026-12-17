import { describe, expect, it } from 'vitest';
import { DEFAULT_DOT_LOOK, DEFAULT_MARK_SIZING, dotLook, markScale, marksShown, type MarkMoment } from '../../src/game';

const at = (m: Partial<MarkMoment>): MarkMoment => ({ phase: 'live', yours: true, callType: 'pass', qbHolds: false, carrying: false, picking: false, ...m });

describe('marks on the turf', () => {
  it('the carrier ring shows while you steer and goes off at the whistle', () => {
    expect(marksShown(at({ carrying: true })).carrierRing).toBe(true);
    expect(marksShown(at({ carrying: true, phase: 'resolved' })).carrierRing).toBe(false);
    expect(marksShown(at({ carrying: true, yours: false })).carrierRing).toBe(false);
  });

  it('receiver tints show pre-snap and while the QB holds a pass, never after the whistle or on the AI\'s plays', () => {
    expect(marksShown(at({ phase: 'presnap' })).tints).toBe(true);
    expect(marksShown(at({ qbHolds: true })).tints).toBe(true);
    expect(marksShown(at({ qbHolds: true, phase: 'resolved' })).tints).toBe(false);
    expect(marksShown(at({ qbHolds: true, callType: 'run' })).tints).toBe(false);
    expect(marksShown(at({ phase: 'presnap', yours: false })).tints).toBe(false);
    expect(marksShown(at({ phase: 'presnap', picking: true })).routes).toBe(false);
  });

  it('a covered dot is a faint point with no glow; an open one is lit and glows wider', () => {
    const closed = dotLook(0);
    const open = dotLook(1);
    expect(closed.glow).toBe(0);
    expect(closed.disc).toBeCloseTo(DEFAULT_DOT_LOOK.disc[0]);
    expect(open.disc).toBeCloseTo(DEFAULT_DOT_LOOK.disc[1]);
    expect(open.glow).toBeCloseTo(DEFAULT_DOT_LOOK.glow);
    expect(open.glowScale).toBeGreaterThan(closed.glowScale);
    expect(dotLook(DEFAULT_DOT_LOOK.glowFrom).glow).toBe(0);
    // Monotonic in openness, and safe on junk.
    let last = -1;
    for (let o = 0; o <= 1; o += 0.1) {
      const g = dotLook(o).glow;
      expect(g).toBeGreaterThanOrEqual(last);
      last = g;
    }
    expect(dotLook(Number.NaN).glow).toBe(0);
    expect(dotLook(5).disc).toBeCloseTo(DEFAULT_DOT_LOOK.disc[1]);
  });

  it('marks grow with the camera\'s distance (to hold their size on a phone), within bounds', () => {
    expect(markScale(10)).toBe(1);
    expect(markScale(DEFAULT_MARK_SIZING.refDistM * 1.5)).toBeCloseTo(1.5);
    expect(markScale(1e4)).toBe(DEFAULT_MARK_SIZING.maxScale);
    expect(markScale(Number.NaN)).toBe(1);
  });
});

describe('the pass target disc takes the guide opacity', () => {
  it('a guide of 0 hides the disc, its ring and its glow; 1 (or none) leaves the look as it was', () => {
    const open = dotLook(1);
    const none = dotLook(1, DEFAULT_DOT_LOOK, 1);
    expect(none).toEqual(open);
    const hidden = dotLook(1, DEFAULT_DOT_LOOK, 0);
    expect(hidden.disc).toBe(0);
    expect(hidden.ring).toBe(0);
    expect(hidden.glow).toBe(0);
    const half = dotLook(1, DEFAULT_DOT_LOOK, 0.5);
    expect(half.disc).toBeCloseTo(open.disc * 0.5);
  });
});
