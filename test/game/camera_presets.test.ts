// The camera presets (J, 2026-12-21; src/game/camera_presets.ts): Tight, Medium and Wide, one config object each.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CAMERA_PRESETS, cameraPreset, DEFAULT_SCREEN, describeCustomView, emptyCustomViews, matchingPreset, nextCameraPreset, parseCameraPreset,
  parseCustomViews, pickedView, presetAdjust, saveCustomView, storedCustomViews, viewAdjust,
} from '../../src/game';
import { overrideCamera } from '../../src/game/camera_adjust';
import { dialedPos } from '../../src/game/camera_dial';
import { applyLosShift } from '../../src/client/game/los_shift';

describe('camera presets', () => {
  it('J’s values: zoom 0.26 / 0.39 / 0.68, all at Line 33% and 1.0 m, on the one base framing', () => {
    expect(CAMERA_PRESETS.list).toEqual([
      { id: 'tight', label: 'Tight', base: 'auto', zoom: 0.26, heightM: 1, losPct: 33 },
      { id: 'medium', label: 'Medium', base: 'auto', zoom: 0.39, heightM: 1, losPct: 33 },
      { id: 'wide', label: 'Wide', base: 'auto', zoom: 0.68, heightM: 1, losPct: 33 },
    ]);
    expect(CAMERA_PRESETS.default).toBe('medium');
    expect(CAMERA_PRESETS.drill).toBe('medium');
  });

  it('cycles Tight → Medium → Wide → Tight', () => {
    expect(nextCameraPreset('tight')).toBe('medium');
    expect(nextCameraPreset('medium')).toBe('wide');
    expect(nextCameraPreset('wide')).toBe('tight');
  });

  it('maps the old stored choices by config; anything else is the default', () => {
    expect(CAMERA_PRESETS.legacy).toEqual({ tight: 'tight', wide: 'wide', auto: 'medium' });
    for (const [was, now] of [['tight', 'tight'], ['wide', 'wide'], ['auto', 'medium'], ['medium', 'medium']]) expect(parseCameraPreset(was)).toBe(now);
    for (const bad of [null, undefined, '', 'Tight', 'toString', 'constructor', 3]) expect(parseCameraPreset(bad)).toBe('medium');
  });

  it('saved Custom views keep their own values: none of a preset’s reaches them', () => {
    const old = parseCustomViews({ v: 1, slots: [{ mode: 'auto', yawDeg: 10 }, { mode: 'tight', yawDeg: 0, zoom: 0.8 }], pick: 0 });
    expect(viewAdjust(pickedView(old))).toEqual({ zoom: 1, heightM: 0, losPct: 33 });
    expect(viewAdjust(old.slots[1]!)).toEqual({ zoom: 0.8, heightM: 0, losPct: 33 });
    expect(describeCustomView(old.slots[0]!)).toBe('Auto · +10°');
    expect(describeCustomView(old.slots[1]!)).toBe('Tight · square · x0.80');
  });

  it('a preset saved to a slot draws the same: its zoom is applied once, not twice', () => {
    for (const p of CAMERA_PRESETS.list) {
      const saved = saveCustomView(emptyCustomViews(), 0, { mode: p.base, yawDeg: 0, ...presetAdjust(p.id) });
      const back = parseCustomViews(JSON.parse(JSON.stringify(storedCustomViews(saved))));
      const view = pickedView(back)!;
      expect(view.mode).toBe(p.base);
      expect(viewAdjust(view)).toEqual(presetAdjust(p.id));
      const look = { x: 3, y: 0, z: -4 }, pos = { x: 3, y: 40, z: -104 };
      expect(overrideCamera(pos, look, viewAdjust(view))).toEqual(overrideCamera(pos, look, presetAdjust(p.id)));
      expect(describeCustomView(view)).toBe(`${p.label} · square`);
      expect(matchingPreset(view.mode, viewAdjust(view))).toBe(cameraPreset(p.id));
    }
    expect(matchingPreset('wide', presetAdjust('tight'))).toBeNull();
  });

  it('the camera dial’s turn goes round the look point under each preset, at the preset’s distance', () => {
    const look = { x: 0, y: 0, z: 0 }, rigAt = { x: 0, y: 40, z: -90 };
    const flat = (v: { x: number; z: number }) => Math.hypot(v.x - look.x, v.z - look.z);
    for (const p of CAMERA_PRESETS.list) {
      // As the screen does it: the dial turns the rig's place, then the preset's values go over that.
      const turned = dialedPos({ pos: rigAt, look }, 30, DEFAULT_SCREEN.camera, { size: { widthYds: 53.33, totalYds: 120 }, yardM: 0.9144 });
      const at = overrideCamera(turned, look, presetAdjust(p.id));
      expect(flat(at)).toBeCloseTo(flat(turned) * p.zoom, 9);
      expect(Math.atan2(at.x, -at.z)).toBeCloseTo(Math.atan2(turned.x, -turned.z), 9);
      expect(at.y).toBeCloseTo(turned.y * p.zoom + p.heightM, 9);
    }
  });

  // A tap is a ray through the drawn camera: a ground spot projected to the screen and cast back lands on itself.
  for (const [name, aspect] of [['upright', 390 / 844], ['sideways', 844 / 390]] as const) {
    it(`screen and ground agree under each preset, ${name}`, () => {
      for (const p of CAMERA_PRESETS.list) {
        const look = { x: 0, y: 0, z: 0 };
        const at = overrideCamera({ x: 0, y: 70, z: -100 }, look, presetAdjust(p.id));
        const camera = new THREE.PerspectiveCamera(aspect < 1 ? 40 : 14, aspect, 1, 2000);
        camera.position.set(at.x, at.y, at.z);
        camera.updateProjectionMatrix();
        applyLosShift(camera, p.losPct);
        camera.lookAt(look.x, look.y, look.z);
        camera.updateMatrixWorld(true);
        const line = new THREE.Vector3(0, 0, 0).project(camera);
        expect((line.y + 1) / 2).toBeCloseTo(p.losPct / 100, 2);
        const ray = new THREE.Raycaster();
        const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        for (const spot of [new THREE.Vector3(0, 0, 0), new THREE.Vector3(2, 0, 3), new THREE.Vector3(-1.5, 0, -2)]) {
          const s = spot.clone().project(camera);
          ray.setFromCamera(new THREE.Vector2(s.x, s.y), camera);
          const hit = ray.ray.intersectPlane(ground, new THREE.Vector3())!;
          expect(hit.distanceTo(spot)).toBeLessThan(1e-6);
        }
      }
    });
  }
});
