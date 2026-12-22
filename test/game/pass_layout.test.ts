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
  NO_PLACES,
  orientationOf,
  overlaps,
  picksUpOnLongPress,
  resolvePlaces,
} from '../../src/game';

// The four controls, a pass's layout and a run's (J, 2026-12-12; src/game/control_places.ts).
const P = DEFAULT_CONTROL_PLACES;
const inside = (p: { x: number; y: number }, r: number, w: number, h: number) => {
  const s = P.safe[orientationOf(w, h)];
  return p.x - r >= s.side - 1e-9 && p.x + r <= w - s.side + 1e-9 && p.y - r >= s.top - 1e-9 && p.y + r <= h - s.bottom + 1e-9;
};
const SCREENS = [[390, 844], [844, 390], [360, 780], [780, 360], [430, 932], [360, 640]] as const;
/** As the game has it: the throw stick off (tap to pass). */
const GAME = { ...DEFAULT_CONTROL_PLACES, off: ['throw'] as const };
const SHOWN = ['moves', 'run', 'camera'] as const;

describe('a pass: the same sides as a run (J, 2026-12-21)', () => {
  it('left: the run stick; right: the camera dial over the moves pad (stick left, the default)', () => {
    for (const [w, h] of SCREENS) {
      const d = defaultPlaces(w, h, { x: w / 2, y: h * 0.7 }, 'stickLeft', GAME, 'pass');
      const spots = controlSpots(w, h, DEFAULT_CONTROLS_LAYOUT);
      expect(d.run).toEqual(clampSafe(spots.stick, P.radiusPx.run, w, h));
      expect(d.moves).toEqual(clampSafe(spots.pad, P.radiusPx.moves, w, h));
      // The (off) throw stick's spot is the d-pad's corner: what the camera framing reads.
      expect(d.throw).toEqual(clampSafe(spots.pad, P.radiusPx.throw, w, h));
      expect(d.camera.x).toBe(d.moves.x);
      expect(d.camera.y).toBeLessThan(d.moves.y);
      expect(d.run.x).toBeLessThan(w / 2);
      for (const id of ['moves', 'camera', 'throw'] as const) expect(d[id].x).toBeGreaterThan(w / 2);
      // The throw stick does not follow the QB on a pass.
      expect(defaultPlaces(w, h, null, 'stickLeft', GAME, 'pass').throw).toEqual(d.throw);
      const run = defaultPlaces(w, h, null, 'stickLeft', GAME, 'run');
      for (const id of SHOWN) expect(d[id]).toEqual(run[id]);
    }
  });

  it('stick right mirrors it: the camera dial and the moves pad on the left', () => {
    const d = defaultPlaces(390, 844, null, 'stickRight', GAME, 'pass');
    expect(d.camera.x).toBeLessThan(195);
    expect(d.moves.x).toBeLessThan(195);
    expect(d.run.x).toBeGreaterThan(195);
    expect(d.throw.x).toBeLessThan(195);
  });

  it('every phone size, both ways up: all whole inside the safe area, none overlapping, nothing pushed off its default', () => {
    for (const [w, h] of SCREENS) {
      for (const side of ['stickRight', 'stickLeft'] as const) {
        for (const kind of ['pass', 'run'] as const) {
          const d = defaultPlaces(w, h, null, side, GAME, kind);
          const at = resolvePlaces(NO_PLACES, w, h, null, side, GAME, kind);
          for (const id of SHOWN) {
            expect(inside(at[id], P.radiusPx[id], w, h), `${id} ${w}x${h} ${side}`).toBe(true);
            expect(overlaps(id, at[id], { moves: at.moves, run: at.run, camera: at.camera }), `${id} ${w}x${h} ${side}`).toBe(false);
            expect(at[id]).toEqual(d[id]);
          }
        }
        // Brought back, the throw stick is pushed clear of the others on a pass.
        const on = resolvePlaces(NO_PLACES, w, h, null, side, P, 'pass');
        for (const id of CONTROL_IDS) {
          expect(inside(on[id], P.radiusPx[id], w, h), `${id} ${w}x${h} ${side} throw on`).toBe(true);
          expect(overlaps(id, on[id], on), `${id} ${w}x${h} ${side} throw on`).toBe(false);
        }
      }
    }
  });

  it('the defaults keep clear of the row before the snap (Change play, as measured for the run layout)', () => {
    const rows = [
      { w: 390, h: 844, box: { l: 10, t: 762, r: 123, b: 802 } },
      { w: 844, h: 390, box: { l: 719, t: 340, r: 832, b: 380 } },
    ];
    for (const { w, h, box } of rows) {
      const at = resolvePlaces(NO_PLACES, w, h, null, 'stickLeft', GAME, 'pass');
      for (const id of SHOWN) {
        const p = at[id], r = P.radiusPx[id];
        const nx = Math.min(Math.max(p.x, box.l), box.r), ny = Math.min(Math.max(p.y, box.t), box.b);
        expect(Math.hypot(p.x - nx, p.y - ny)).toBeGreaterThan(r);
      }
    }
  });

  it('a pass and a run keep their own places: a drop on a pass moves nothing on a run', () => {
    const saved = dropControl(NO_PLACES, 'camera', { x: 195, y: 400 }, 390, 844, null, 'stickLeft', GAME, 'pass')!;
    expect(saved.portrait.camera).toEqual({ x: 0.5, y: 400 / 844 });
    expect(resolvePlaces(saved, 390, 844, null, 'stickLeft', GAME, 'pass').camera).toEqual({ x: 195, y: 400 });
    // The run layout reads its own saved places (none here): its defaults.
    expect(resolvePlaces(NO_PLACES, 390, 844, null, 'stickLeft', GAME, 'run')).toEqual(resolvePlaces(NO_PLACES, 390, 844, null, undefined, GAME));
  });

  it('a press on the dial picks it up; a drop onto another control is pushed clear', () => {
    const at = resolvePlaces(NO_PLACES, 390, 844, null, 'stickLeft', GAME, 'pass');
    expect(controlAt(at.camera, at, GAME)).toBe('camera');
    const s = dropControl(NO_PLACES, 'camera', at.moves, 390, 844, null, 'stickLeft', GAME, 'pass')!;
    const moved = resolvePlaces(s, 390, 844, null, 'stickLeft', GAME, 'pass');
    for (const id of SHOWN) expect(overlaps(id, moved[id], { moves: moved.moves, run: moved.run, camera: moved.camera })).toBe(false);
  });
});

describe('a run: the camera dial over the moves pad', () => {
  it('run stick bottom left, moves pad bottom right, throw stick on the QB; the dial straight over the pad', () => {
    for (const [w, h] of SCREENS) {
      const qb = { x: w / 2, y: h * 0.6 };
      const d = defaultPlaces(w, h, qb);
      const spots = controlSpots(w, h, DEFAULT_CONTROLS_LAYOUT);
      expect(d.moves).toEqual(clampSafe(spots.pad, P.radiusPx.moves, w, h));
      expect(d.run).toEqual(clampSafe(spots.stick, P.radiusPx.run, w, h));
      expect(d.throw).toEqual(qb);
      // Straight over the pad, held inside the safe area (on a short screen sideways it sits a little lower).
      expect(d.camera).toEqual(clampSafe({ x: d.moves.x, y: d.moves.y - P.radiusPx.moves - P.radiusPx.camera - P.stackGapPx }, P.radiusPx.camera, w, h));
      const at = resolvePlaces(NO_PLACES, w, h, qb);
      for (const id of CONTROL_IDS) {
        expect(inside(at[id], P.radiusPx[id], w, h)).toBe(true);
        expect(overlaps(id, at[id], at)).toBe(false);
      }
    }
  });
});

describe('the camera dial never picks up on a long press', () => {
  it('a long press picks up the moves pad, the run stick and the throw stick, not the dial (a slow turn would read as one)', () => {
    expect(CONTROL_IDS.filter((id) => picksUpOnLongPress(id))).toEqual(['moves', 'run', 'throw']);
  });

  it('the screen arms the long press only through picksUpOnLongPress, and not on the dial', async () => {
    const { readFileSync } = await import('node:fs');
    const screen = readFileSync('src/client/game/screen.ts', 'utf8');
    expect(screen).toContain('if (id && picksUpOnLongPress(id, PL)) armLongPress(e.pointerId, id);');
    expect(screen.match(/armLongPress\(/g)?.length).toBe(1); // that one call (its definition is `armLongPress = (`)
  });
});
