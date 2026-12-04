// J: "Thumb blocks view of ball carrier too often." Your carry shot puts the carrier `band.carryAt` of the way down the
// free band (under the HUD, over the dial), measured on a 390 x 844 phone through the real rule and 3d_engine's rig.
import { describe, expect, it } from 'vitest';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { createPlay, renderView, step, type PlayState } from '../../engine/src';
import { cameraInput, fitCarry, isCarry, DEFAULT_SCREEN, DEFAULT_TUTORIAL, lessonPlay, rigConfig, toWorld, type CameraShot, type ScreenBand } from '../../src/game';

type P = { x: number; y: number; z: number };
const W = 390, H = 844;
const size = { widthYds: 53.33, totalYds: 120 };
const yardM = DEFAULT_SCREEN.yardM;
const cam = DEFAULT_SCREEN.camera;
const BAND: ScreenBand = { top: 110 / H, bottom: 690 / H };

const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P, b: P): P => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: P): P => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };

function restY(input: CameraShot, p: P): number {
  const rigCfg = rigConfig(BROADCAST, cam.rig) as { behind: Record<string, number>; frame: Record<string, number> };
  rigCfg.behind['ahead'] = input.ahead;
  if (input.frameTight !== undefined) rigCfg.frame['tight'] = input.frameTight;
  if (input.behind) { rigCfg.behind['back'] = input.behind.back; rigCfg.behind['height'] = input.behind.height; }
  const rig = createBroadcast({ variant: 'behind', cfg: rigCfg });
  let shot = rig.update(input, 1 / 30);
  for (let k = 0; k < 300; k++) shot = rig.update(input, 1 / 30);
  const f = norm(sub(shot.look, shot.pos));
  const r = norm(cross(f, { x: 0, y: 1, z: 0 }));
  const u = cross(r, f);
  const d = sub(p, shot.pos);
  return (H / 2 - (dot(d, u) / dot(d, f) / Math.tan((shot.fov * Math.PI) / 360)) * (H / 2)) / H;
}

describe('your carry: the carrier clear of the steering thumb', () => {
  const ix = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'run');
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, ix);
  let s: PlayState = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  s = step(s, [{ type: 'snap' }], config);
  const shots: { y0: number; y1: number }[] = [];
  for (let k = 0; k < 120 && s.phase === 'live'; k++) {
    s = step(s, [], config);
    const view = renderView(s, config);
    if (!isCarry(view) || k % 10) continue;
    const framing = { view, prev: null, offense: 0 as const, routePoints: [], ballTarget: null, size, yardM, tickMs: config.sim.tickMs };
    const plain = cameraInput(framing, cam, W / H);
    const fitted = fitCarry(plain, framing, cam, BAND);
    const c = view.players.find((p) => p.id === view.ball.carrierId)!;
    const w = toWorld(c.pos, 1, 0, size, yardM);
    shots.push({ y0: restY(plain, w), y1: restY(fitted, w) });
  }
  it('sits carryAt of the way down the free band, well above the dial', () => {
    expect(shots.length).toBeGreaterThan(2);
    const target = BAND.top + (BAND.bottom - BAND.top) * cam.band.carryAt;
    for (const { y0, y1 } of shots) {
      expect(Math.abs(y1 - target)).toBeLessThan(0.04);
      expect(y1).toBeLessThan(y0 + 0.01);
    }
  });
});
