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
  it('run stick bottom left, moves pad bottom right, throw stick over the QB; the stick side mirrors the corners', () => {
    const d = defaultPlaces(390, 844, { x: 200, y: 600 });
    const spots = controlSpots(390, 844, DEFAULT_CONTROLS_LAYOUT);
    expect(d.moves).toEqual(clampSafe(spots.pad, P.radiusPx.moves, 390, 844));
    expect(d.run).toEqual(clampSafe(spots.stick, P.radiusPx.run, 390, 844));
    expect(d.moves.x).toBe(spots.pad.x);
    expect(d.moves.x).toBeGreaterThan(195);
    expect(d.run.x).toBeLessThan(195);
    expect(d.camera.x).toBe(d.moves.x);
    expect(d.throw).toEqual({ x: 200, y: 600 });
    const flipped = defaultPlaces(390, 844, null, 'stickRight');
    expect(flipped.run.x).toBeGreaterThan(195);
    expect(flipped.moves.x).toBeLessThan(195);
    expect(flipped.camera.x).toBeLessThan(195);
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

  it('the defaults keep clear of the row before the snap (Change play; measured at 390x844 and 844x390 in the demo build)', () => {
    // Change play: x 10..123, y 762..802 upright; x 719..832, y 340..380 sideways.
    const rows = [
      { w: 390, h: 844, box: { l: 10, t: 762, r: 123, b: 802 } },
      { w: 844, h: 390, box: { l: 719, t: 340, r: 832, b: 380 } },
    ];
    for (const { w, h, box } of rows) {
      const at = resolvePlaces(NO_PLACES, w, h, null);
      for (const id of CONTROL_IDS) {
        const p = at[id], r = P.radiusPx[id];
        const nx = Math.min(Math.max(p.x, box.l), box.r), ny = Math.min(Math.max(p.y, box.t), box.b);
        expect(Math.hypot(p.x - nx, p.y - ny)).toBeGreaterThan(r);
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

  it('a layout saved on a big phone (430x932) is pushed apart pairwise on a small one (360x780); none fits, the defaults', () => {
    // Moves and run dropped side by side, just clear, on the big phone; the throw stick between them, just above.
    let s: SavedPlaces = NO_PLACES;
    s = dropControl(s, 'moves', { x: 150, y: 620 }, 430, 932, null)!;
    s = dropControl(s, 'run', { x: 150 + P.radiusPx.moves + P.radiusPx.run + P.gapPx, y: 620 }, 430, 932, null)!;
    s = dropControl(s, 'throw', { x: 210, y: 620 - 125 }, 430, 932, null)!;
    const big = resolvePlaces(s, 430, 932, null);
    for (const id of CONTROL_IDS) expect(overlaps(id, big[id], big)).toBe(false);
    // Scaled down as fractions they would crowd: each pair is pushed apart, all inside the safe area.
    // (The three dropped; the camera dial stays at its default.)
    const crowd = Object.fromEntries((['moves', 'run', 'throw'] as const).map((id) => [id, fromFraction(s.portrait[id]!, 360, 780)])) as Record<(typeof CONTROL_IDS)[number], { x: number; y: number }>;
    expect(overlaps('moves', crowd.moves, crowd)).toBe(true);
    const small = resolvePlaces(s, 360, 780, null);
    for (const id of CONTROL_IDS) {
      expect(overlaps(id, small[id], small)).toBe(false);
      expect(inside(small[id], P.radiusPx[id], 360, 780)).toBe(true);
    }
    // A screen too small for the saved three apart falls back to the defaults.
    const tiny: SavedPlaces = { portrait: { moves: { x: 0.5, y: 0.6 }, run: { x: 0.5, y: 0.6 }, throw: { x: 0.5, y: 0.6 } }, landscape: {} };
    expect(resolvePlaces(tiny, 300, 420, null)).toEqual(resolvePlaces(NO_PLACES, 300, 420, null));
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
    const qb = { x: 195, y: 420 };
    expect(resolvePlaces(NO_PLACES, 390, 844, qb)).toEqual(defaultPlaces(390, 844, qb));
    // With no QB on screen the throw stick waits bottom middle, pushed clear of the corner ones.
    const r = resolvePlaces(NO_PLACES, 390, 844, null), d = defaultPlaces(390, 844, null);
    expect([r.moves, r.run]).toEqual([d.moves, d.run]);
    for (const id of CONTROL_IDS) expect(overlaps(id, r[id], r)).toBe(false);
  });
});
