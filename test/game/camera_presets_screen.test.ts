/**
 * Screen and ground agree under each camera preset, through the game screen itself (./tap_screen_harness.ts): its rig,
 * the camera dial's turn, the preset's zoom, height and line, and `groundAt`. A field spot is put on the screen through
 * the drawn camera and tapped; the pass the screen sends must land back on that spot.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { camera, config, dom, dotsNow, live, places, press, qb, rec, screenAt, settle, thrown, wait } from './tap_screen_harness';
import { CAMERA_PRESETS, DEFAULT_CONTROL_PLACES, DEFAULT_CONTROLS, DEFAULT_SCREEN, presetAdjust, toWorld } from '../../src/game';
import { DEFAULT_TAP_THROW as C } from '../../src/game/tap_throw';

type Spot = { x: number; y: number };

/** Where a spot on the turf (height 0, `groundAt`'s plane) is on the screen now; you are team 0. */
function onTurf(at: Spot): Spot {
  const c = config().sport.field;
  const q = toWorld(at, 0, 0, { widthYds: c.widthYds, totalYds: c.lengthYds + 2 * c.endZoneYds }, DEFAULT_SCREEN.yardM);
  const v = new THREE.Vector3(q.x, q.y, q.z).project(camera());
  return { x: ((v.x + 1) / 2) * dom.size.w, y: ((1 - v.y) / 2) * dom.size.h };
}

/** A spot past the QB a tap would read as open field: on the screen, clear of every dot and control. */
function openSpot(): Spot {
  const R = DEFAULT_CONTROL_PLACES.radiusPx;
  const p = places();
  const controls = [[p.moves, R.moves], [p.run, DEFAULT_CONTROLS.touch.dial.grabRadiusPx], [p.camera, R.camera]] as const;
  for (const dy of [3, 5, 8, 2, 11]) for (const dx of [0, 2, -2, 4, -4]) {
    const spot = { x: qb().pos.x + dx, y: qb().pos.y + dy };
    const s = onTurf(spot);
    if (s.x < 0 || s.x > dom.size.w || s.y < 0 || s.y > dom.size.h) continue;
    if (dotsNow().some((d) => Math.hypot(screenAt(d.at).x - s.x, screenAt(d.at).y - s.y) <= C.dotRadiusPx + 4)) continue;
    if (controls.some(([at, r]) => Math.hypot(at.x - s.x, at.y - s.y) <= r + 4)) continue;
    return spot;
  }
  throw new Error('no open spot on the screen');
}

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('screen and ground agree, %s', (_name, w, h) => {
  for (const p of CAMERA_PRESETS.list) {
    for (const yaw of [0, 45]) {
      it(`${p.label}, camera dial at ${yaw} degrees`, async () => {
        localStorage.setItem('football-game.camera.v1', p.id);
        Object.assign(window, { localStorage });
        await live(w, h);
        const hooks = (window as unknown as { __game: { camYaw: (deg?: number) => number } }).__game;
        if (yaw) hooks.camYaw(yaw);
        await wait(100);
        expect(hooks.camYaw()).toBeCloseTo(yaw, 6);
        // The preset is in force: the line is drawn `losPct` % up the screen, and a turned camera stands off to the side.
        expect(camera().projectionMatrix.elements[9]).toBeCloseTo(1 - (2 * presetAdjust(p.id).losPct) / 100, 9);
        if (yaw) expect(Math.abs(camera().position.x)).toBeGreaterThan(1);
        rec.sent.length = 0;
        const spot = openSpot();
        press(onTurf(spot)).up();
        await settle();
        expect(thrown()).toEqual([{ type: 'throwAt', x: expect.closeTo(spot.x, 6), y: expect.closeTo(spot.y, 6), style: 'touch' }]);
      });
    }
  }
});
