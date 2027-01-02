import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STILL, StillCamera, type Inset, type P3 } from '../../src/game/still_camera';

const YD = 0.9144;
// Both ways a team can attack: x runs the other way round when they turn.
const worlds = { up: (p: { x: number; y: number }, h: number): P3 => ({ x: -p.x * YD, y: h * YD, z: p.y * YD }), down: (p: { x: number; y: number }, h: number): P3 => ({ x: p.x * YD, y: h * YD, z: -p.y * YD }) };
const SCREENS: [string, { w: number; h: number }, Inset][] = [['upright', { w: 390, h: 844 }, { top: 300, right: 6, bottom: 90, left: 6 }], ['sideways', { w: 844, h: 390 }, { top: 44, right: 20, bottom: 24, left: 290 }]];
/** Where the real camera draws a spot, px. */
function draw(shot: { pos: P3; look: P3; fovDeg: number }, size: { w: number; h: number }, at: P3): { x: number; y: number } {
  const c = new THREE.PerspectiveCamera(shot.fovDeg, size.w / size.h, 0.1, 2000);
  c.position.set(shot.pos.x, shot.pos.y, shot.pos.z);
  c.lookAt(shot.look.x, shot.look.y, shot.look.z);
  c.updateMatrixWorld();
  const v = new THREE.Vector3(at.x, at.y, at.z).project(c);
  return { x: ((v.x + 1) / 2) * size.w, y: ((1 - v.y) / 2) * size.h };
}
const line = [{ pos: { x: 4, y: 44 } }, { pos: { x: 49, y: 44 } }, { pos: { x: 27, y: 40 } }, { pos: { x: 19, y: 57 } }, { pos: { x: 35, y: 57 } }];

describe('the camera that stands still', () => {
  for (const [name, size, inset] of SCREENS) for (const [way, world] of Object.entries(worlds)) {
    it(`has every man, head to foot, clear of the card (${name}, attacking ${way})`, () => {
      const cam = new StillCamera(), shot = cam.update(line, world, size, inset, 0.016)!;
      for (const m of line) for (const h of [0, STILL.tallYds]) {
        const at = draw(shot, size, world(m.pos, h));
        expect(at.x).toBeGreaterThanOrEqual(inset.left - 0.5); expect(at.x).toBeLessThanOrEqual(size.w - inset.right + 0.5);
        expect(at.y).toBeGreaterThanOrEqual(inset.top - 0.5); expect(at.y).toBeLessThanOrEqual(size.h - inset.bottom + 0.5);
      }
      // The offense's left is the screen's left, and up the field is up.
      const px = (p: { x: number; y: number }) => draw(shot, size, world(p, 0));
      expect(px(line[0]!.pos).x).toBeLessThan(px(line[1]!.pos).x);
      expect(px(line[3]!.pos).y).toBeLessThan(px(line[2]!.pos).y);
    });
  }
  it('does not move while everyone stays inside, moves back for a man who runs off, and never comes in again', () => {
    const [, size, inset] = SCREENS[1]!, cam = new StillCamera(), first = cam.update(line, worlds.up, size, inset, 0.016)!;
    expect(cam.update(line.map((m) => ({ pos: { x: (m.pos.x + 27) / 2, y: m.pos.y } })), worlds.up, size, inset, 0.016)!.pos).toEqual(first.pos);
    const run = { pos: { x: 45, y: 50 }, vel: { x: 7, y: 7 } };
    let shot = first;
    for (let i = 0; i < 400; i++) {
      // Out past the widest man and deep, then he stops.
      if (i < 130) { run.pos.x += 7 / 60; run.pos.y += 7 / 60; } else run.vel = { x: 0, y: 0 };
      shot = cam.update([...line, run], worlds.up, size, inset, 1 / 60)!;
      const at = draw(shot, size, worlds.up(run.pos, STILL.tallYds));
      expect(at.x).toBeLessThan(size.w); expect(at.y).toBeGreaterThan(0);
    }
    expect(shot.pos.y).toBeGreaterThan(first.pos.y);
    const far = shot.pos;
    for (let i = 0; i < 300; i++) shot = cam.update(line, worlds.up, size, inset, 1 / 60)!;
    expect(shot.pos.y).toBeGreaterThanOrEqual(far.y - 1e-6);
  });
});
