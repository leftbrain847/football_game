// Thumb sides (J, 2026-12-21; docs/decisions/thumb_sides.md): the run stick on the left, the d-pad and camera dial on the
// right, HIKE small in the d-pad's middle; new storage keys, so everyone starts on the new sides once.
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTROL_PLACES, DEFAULT_CONTROLS_SIDE, NO_PLACES, orientationOf, overlaps, resolvePlaces } from '../../src/game';
import { DEFAULT_FLICK_THROW, dpadHike } from '../../src/game/flick_throw';
import { controlsOff } from '../../src/game/throw_method';
import { CONTROL_PLACES, loadLayouts } from '../../src/client/game/control_places';
import { CONTROLS_SIDE, loadControlsSide } from '../../src/client/controls_side';

const P = { ...DEFAULT_CONTROL_PLACES, off: controlsOff() };
const SCREENS = [[390, 844], [844, 390], [360, 640]] as const;
const SHOWN = ['run', 'moves', 'camera'] as const;

describe('thumb sides', () => {
  it.each(SCREENS)('%i x %i: run stick left, d-pad and camera right, mirrored for stick right, no overlap', (w, h) => {
    for (const kind of ['run', 'pass'] as const) {
      for (const side of ['stickLeft', 'stickRight'] as const) {
        const at = resolvePlaces(NO_PLACES, w, h, null, side, P, kind);
        const left = side === 'stickLeft';
        expect(at.run.x < w / 2).toBe(left);
        expect(at.moves.x > w / 2).toBe(left);
        expect(at.camera.x > w / 2).toBe(left);
        const s = P.safe[orientationOf(w, h)];
        for (const id of SHOWN) {
          const r = P.radiusPx[id];
          expect(overlaps(id, at[id], { run: at.run, moves: at.moves, camera: at.camera }), id).toBe(false);
          expect(at[id].x - r).toBeGreaterThanOrEqual(s.side);
          expect(at[id].x + r).toBeLessThanOrEqual(w - s.side);
          expect(at[id].y - r).toBeGreaterThanOrEqual(s.top);
          expect(at[id].y + r).toBeLessThanOrEqual(h - s.bottom);
        }
      }
    }
  });

  it('HIKE is one small circle in the middle of the d-pad', () => {
    expect(dpadHike({ x: 300, y: 700 })).toEqual([{ id: 'moves', centre: { x: 300, y: 700 }, r: DEFAULT_FLICK_THROW.hike.padR }]);
    expect(DEFAULT_FLICK_THROW.hike.padR).toBeLessThan(DEFAULT_CONTROL_PLACES.radiusPx.moves / 2);
  });

  it('the new keys: sides and places saved under v1 are left stored and unread', () => {
    const old = new Map([
      ['football-game.controls-side.v1', 'stickRight'],
      ['football-game.control-places.v1', JSON.stringify({ portrait: { run: { x: 0.8, y: 0.9 } }, landscape: {} })],
      ['football-game.control-places.pass.v1', JSON.stringify({ portrait: { camera: { x: 0.2, y: 0.5 } }, landscape: {} })],
    ]);
    const kept = new Map(old);
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    expect(loadControlsSide(store)).toBe(DEFAULT_CONTROLS_SIDE);
    expect(loadControlsSide(store)).toBe('stickLeft');
    expect(loadLayouts(store)).toEqual({ run: NO_PLACES, pass: NO_PLACES });
    expect(kept).toEqual(old);
    expect([CONTROLS_SIDE.key, CONTROL_PLACES.key, CONTROL_PLACES.passKey]).toEqual(['football-game.controls-side.v2', 'football-game.control-places.v2', 'football-game.control-places.pass.v2']);
  });
});
