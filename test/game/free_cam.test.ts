import { describe, expect, it } from 'vitest';
import { DEFAULT_FREE_CAM as C, FREE_CAM_HOME, freeCamDrag, freeCamMoved, freeCamShot, freeCamTurn, freeCamWheel, freeCamZoom, type CamShot } from '../../src/game/free_cam';

const shot: CamShot = { pos: { x: 0, y: 12, z: -30 }, look: { x: 0, y: 0, z: 0 }, fov: 40 };
const dist = (s: CamShot) => Math.hypot(s.pos.x - s.look.x, s.pos.y - s.look.y, s.pos.z - s.look.z);

describe('the free camera for watching', () => {
  it('at home the rig\'s shot is untouched (the same object)', () => {
    expect(freeCamMoved(FREE_CAM_HOME)).toBe(false);
    expect(freeCamShot(shot, FREE_CAM_HOME)).toBe(shot);
  });

  it('a turn orbits the look point: same distance, same height, same look, and never changes the rig\'s shot', () => {
    const before = JSON.stringify(shot);
    const s = freeCamShot(shot, freeCamTurn(FREE_CAM_HOME, 90, 0));
    expect(dist(s)).toBeCloseTo(dist(shot));
    expect(s.pos.y).toBeCloseTo(shot.pos.y);
    expect(s.look).toEqual(shot.look);
    // From behind (−z) a quarter turn to the camera's left puts it on the −x side.
    expect(s.pos.x).toBeCloseTo(-30);
    expect(s.pos.z).toBeCloseTo(0);
    expect(JSON.stringify(shot)).toBe(before);
  });

  it('a full turn in steps comes back to where it began', () => {
    let c = FREE_CAM_HOME;
    for (let i = 0; i < 24; i++) c = freeCamTurn(c, 15, 0);
    expect(c.yawDeg).toBeCloseTo(0);
  });

  it('dragging sideways turns by degPerPx, the scene following the finger; dragging down lifts the camera', () => {
    const c = freeCamDrag(FREE_CAM_HOME, 100, 50);
    expect(c.yawDeg).toBeCloseTo(-100 * C.degPerPx);
    expect(c.pitchDeg).toBeCloseTo(50 * C.degPerPx);
    expect(freeCamShot(shot, c).pos.y).toBeGreaterThan(shot.pos.y);
  });

  it('zoom 2 halves the distance; zoom and distance stay inside their limits', () => {
    expect(dist(freeCamShot(shot, freeCamZoom(FREE_CAM_HOME, 2)))).toBeLessThan(dist(shot) * 0.52);
    let c = FREE_CAM_HOME;
    for (let i = 0; i < 40; i++) c = freeCamZoom(c, 2);
    expect(c.zoom).toBe(C.maxZoom);
    expect(dist(freeCamShot(shot, c))).toBeGreaterThanOrEqual(C.minDistM - 1e-9);
    for (let i = 0; i < 80; i++) c = freeCamZoom(c, 0.5);
    expect(c.zoom).toBe(C.minZoom);
    expect(dist(freeCamShot(shot, c))).toBeLessThanOrEqual(C.maxDistM + 1e-9);
    expect(freeCamZoom(FREE_CAM_HOME, 0)).toBe(FREE_CAM_HOME);
    expect(freeCamZoom(FREE_CAM_HOME, NaN)).toBe(FREE_CAM_HOME);
  });

  it('the wheel zooms in on scroll up and out on scroll down', () => {
    expect(freeCamWheel(FREE_CAM_HOME, -120).zoom).toBeGreaterThan(1);
    expect(freeCamWheel(FREE_CAM_HOME, 120).zoom).toBeLessThan(1);
  });

  it('the camera never goes under the grass or over the top, however far it is tilted', () => {
    for (const pitch of [-90, -45, 45, 90]) {
      for (const zoom of [C.minZoom, 1, C.maxZoom]) {
        const s = freeCamShot(shot, { yawDeg: 37, pitchDeg: pitch, zoom });
        expect(s.pos.y).toBeGreaterThanOrEqual(C.minHeightM);
        const flat = Math.hypot(s.pos.x - s.look.x, s.pos.z - s.look.z);
        expect(flat).toBeGreaterThan(0);
        for (const v of [s.pos.x, s.pos.y, s.pos.z]) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });

  it('zoomed in, the look point rises toward a player\'s middle and no higher', () => {
    const s = freeCamShot(shot, { yawDeg: 0, pitchDeg: 0, zoom: 8 });
    expect(s.look.y).toBeGreaterThan(0.8);
    expect(s.look.y).toBeLessThanOrEqual(C.lookHeightM);
    expect(freeCamShot(shot, { yawDeg: 0, pitchDeg: 0, zoom: 0.5 }).look.y).toBe(0);
  });
});
