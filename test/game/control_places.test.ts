import { describe, expect, it } from 'vitest';
import {
  clampSafe,
  controlAt,
  controlSpots,
  CONTROL_IDS,
  DEFAULT_CONTROL_PLACES,
  DEFAULT_CONTROLS_LAYOUT,
  defaultPlaces,
  dropControl,
  fromFraction,
  NO_PLACES,
  orientationOf,
  overlaps,
  parsePlaces,
  resolvePlaces,
  snapApart,
  toFraction,
  type SavedPlaces,
} from '../../src/game';

const P = DEFAULT_CONTROL_PLACES;
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const inside = (p: { x: number; y: number }, r: number, w: number, h: number) => {
  const s = P.safe[orientationOf(w, h)];
  return p.x - r >= s.side - 1e-9 && p.x + r <= w - s.side + 1e-9 && p.y - r >= s.top - 1e-9 && p.y + r <= h - s.bottom + 1e-9;
};

describe('the controls layout: defaults', () => {
  it('moves pad bottom left, run stick bottom right, throw stick over the QB; the stick side mirrors the corners', () => {
    const d = defaultPlaces(390, 844, { x: 200, y: 600 });
    const spots = controlSpots(390, 844, DEFAULT_CONTROLS_LAYOUT);
    expect(d.moves).toEqual(spots.pad);
    expect(d.run).toEqual(spots.stick);
    expect(d.moves.x).toBeLessThan(195);
    expect(d.run.x).toBeGreaterThan(195);
    expect(d.throw).toEqual({ x: 200, y: 600 });
    const flipped = defaultPlaces(390, 844, null, 'stickLeft');
    expect(flipped.run.x).toBeLessThan(195);
    expect(flipped.moves.x).toBeGreaterThan(195);
    // No QB on screen: the throw stick waits bottom middle.
    expect(defaultPlaces(390, 844, null).throw.x).toBe(195);
  });

  it('the defaults never overlap and sit inside the safe area, both ways up', () => {
    for (const [w, h] of [[390, 844], [844, 390]] as const) {
      const at = resolvePlaces(NO_PLACES, w, h, { x: w / 2, y: h * 0.7 });
      for (const id of CONTROL_IDS) {
        expect(inside(at[id], P.radiusPx[id], w, h)).toBe(true);
        expect(overlaps(id, at[id], at)).toBe(false);
      }
    }
  });

  it('the throw stick follows the QB but is pushed clear of a corner control he walks onto', () => {
    const d = defaultPlaces(390, 844, null);
    const at = resolvePlaces(NO_PLACES, 390, 844, d.run);
    expect(gap(at.throw, at.run)).toBeGreaterThanOrEqual(P.radiusPx.run + P.radiusPx.throw + P.gapPx - 1e-6);
  });
});

describe('the controls layout: placing', () => {
  it('a drop is saved as a fraction for this orientation and restored the same on another phone size', () => {
    const saved = dropControl(NO_PLACES, 'throw', { x: 195, y: 560 }, 390, 844, null)!;
    expect(saved.portrait.throw).toEqual({ x: 0.5, y: 560 / 844 });
    expect(saved.landscape.throw).toBeUndefined();
    expect(resolvePlaces(saved, 390, 844, { x: 10, y: 300 }).throw).toEqual({ x: 195, y: 560 });
    // A bigger phone, the same share of it.
    const big = resolvePlaces(saved, 430, 932, null).throw;
    expect(big.x).toBeCloseTo(215, 9);
    expect(big.y).toBeCloseTo(932 * (560 / 844), 9);
    // Turned sideways: its own (default) place.
    expect(resolvePlaces(saved, 844, 390, null).throw).toEqual(defaultPlaces(844, 390, null).throw);
    expect(fromFraction(toFraction({ x: 12, y: 34 }, 390, 844), 390, 844)).toEqual({ x: 12, y: 34 });
  });

  it('a drop past the edge is held inside the safe area', () => {
    for (const [w, h] of [[390, 844], [844, 390]] as const) {
      const s = dropControl(NO_PLACES, 'run', { x: w + 50, y: -40 }, w, h, null)!;
      const at = resolvePlaces(s, w, h, null).run;
      expect(inside(at, P.radiusPx.run, w, h)).toBe(true);
    }
    expect(clampSafe({ x: 0, y: 0 }, 50, 390, 844)).toEqual({ x: P.safe.portrait.side + 50, y: P.safe.portrait.top + 50 });
  });

  it('a stored place out of the safe area (another phone) is held inside it as it is read', () => {
    const saved: SavedPlaces = { portrait: { moves: { x: 0, y: 1 } }, landscape: {} };
    expect(inside(resolvePlaces(saved, 390, 844, null).moves, P.radiusPx.moves, 390, 844)).toBe(true);
  });

  it('two controls never overlap: a drop onto another is pushed clear of it', () => {
    const d = defaultPlaces(390, 844, null);
    const s = dropControl(NO_PLACES, 'moves', { x: d.run.x - 10, y: d.run.y }, 390, 844, null)!;
    const at = resolvePlaces(s, 390, 844, null);
    expect(overlaps('moves', at.moves, at)).toBe(false);
    expect(gap(at.moves, at.run)).toBeGreaterThanOrEqual(P.radiusPx.moves + P.radiusPx.run + P.gapPx - 1e-6);
  });

  it('a drop with no room anywhere near is refused', () => {
    // Two controls boxing in a tiny screen: nowhere for the third.
    const others = { moves: { x: 60, y: 300 }, run: { x: 180, y: 300 } };
    expect(snapApart('throw', { x: 120, y: 300 }, others, 240, 420)).toBeNull();
  });

  it('a press picks up the control under it', () => {
    const at = defaultPlaces(390, 844, { x: 195, y: 560 });
    expect(controlAt(at.run, at)).toBe('run');
    expect(controlAt({ x: at.moves.x + 10, y: at.moves.y }, at)).toBe('moves');
    expect(controlAt({ x: 195, y: 300 }, at)).toBeNull();
  });
});

describe('the controls layout: stored and reset', () => {
  it('reads back what was saved; drops anything out of range or unreadable', () => {
    const saved: SavedPlaces = { portrait: { run: { x: 0.8, y: 0.9 } }, landscape: { throw: { x: 0.5, y: 0.7 } } };
    expect(parsePlaces(JSON.stringify(saved))).toEqual(saved);
    expect(parsePlaces(JSON.stringify({ portrait: { run: { x: 2, y: 0.5 }, moves: { x: 'a' } } }))).toEqual(NO_PLACES);
    expect(parsePlaces('nope')).toEqual(NO_PLACES);
    expect(parsePlaces(null)).toEqual(NO_PLACES);
  });

  it('reset (no places) is every default', () => {
    expect(resolvePlaces(NO_PLACES, 390, 844, null)).toEqual(defaultPlaces(390, 844, null));
  });
});
