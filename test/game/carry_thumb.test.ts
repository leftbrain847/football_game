// Your carry at rest on a 390 x 844 phone, through the real rule and 3d_engine's rig: behind the play the ball (in his
// hands) sits in the middle of the screen (J, 2026-12-06: "ball should always be in the middle of the screen"; it
// replaced the carrier held low, J 2026-12-05: "Thumb blocks view of ball carrier too often"), with the field a good
// 20 yards across round him; held sideways on the sideline shot he stands `carryAtX` across. The moving rig is
// test/game/carry_frame.test.ts.
import { describe, expect, it } from 'vitest';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { createPlay, renderView, step, type PlayState } from '../../engine/src';
import { cameraInput, centerOnBall, fitCarry, screenAcross, isCarry, DEFAULT_SCREEN, DEFAULT_TUTORIAL, lessonPlay, rigConfig, toWorld, type CameraShot } from '../../src/game';

type P = { x: number; y: number; z: number };
const W = 390, H = 844;
const size = { widthYds: 53.33, totalYds: 120 };
const yardM = DEFAULT_SCREEN.yardM;
const cam = DEFAULT_SCREEN.camera;

const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P, b: P): P => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: P): P => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };

/** Where each point lands on the screen (fractions, 0 = top / left) with the rig at rest on the shot. */
function rest(input: CameraShot, pts: P[]): { x: number; y: number }[] {
  const rigCfg = rigConfig(BROADCAST, cam.rig) as { behind: Record<string, number>; frame: Record<string, number> };
  rigCfg.behind['ahead'] = input.ahead;
  if (input.frameTight !== undefined) rigCfg.frame['tight'] = input.frameTight;
  if (input.margin !== undefined) rigCfg.frame['margin'] = input.margin;
  if (input.behind) { rigCfg.behind['back'] = input.behind.back; rigCfg.behind['height'] = input.behind.height; }
  const rig = createBroadcast({ variant: 'behind', cfg: rigCfg });
  let shot = rig.update(input, 1 / 30);
  for (let k = 0; k < 300; k++) shot = rig.update(input, 1 / 30);
  const f = norm(sub(shot.look, shot.pos));
  const r = norm(cross(f, { x: 0, y: 1, z: 0 }));
  const u = cross(r, f);
  const t = Math.tan((shot.fov * Math.PI) / 360);
  return pts.map((p) => {
    const d = sub(p, shot.pos), z = dot(d, f);
    return { x: 0.5 + dot(d, r) / z / (t * (W / H)) / 2, y: 0.5 - dot(d, u) / z / t / 2 };
  });
}

describe('your carry: the ball in the middle, the field round him in view', () => {
  const ix = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'run');
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, ix);
  let s: PlayState = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  s = step(s, [{ type: 'snap' }], config);
  const shots: { ball: { x: number; y: number }; across: number }[] = [];
  for (let k = 0; k < 120 && s.phase === 'live'; k++) {
    s = step(s, [], config);
    const view = renderView(s, config);
    if (!isCarry(view) || k % 10) continue;
    const framing = { view, prev: null, offense: 0 as const, routePoints: [], ballTarget: null, size, yardM, tickMs: config.sim.tickMs };
    const centered = centerOnBall(cameraInput(framing, cam, W / H), framing, cam);
    const b = view.ball;
    const [ball, side] = rest(centered, [toWorld(b.pos, b.height, 0, size, yardM), toWorld({ x: b.pos.x + 1, y: b.pos.y }, b.height, 0, size, yardM)]);
    shots.push({ ball: ball!, across: 1 / Math.abs(side!.x - ball!.x) });
  }
  it('sits in the middle of the screen, 20 yards or more across', () => {
    expect(shots.length).toBeGreaterThan(2);
    for (const { ball, across } of shots) {
      expect(Math.abs(ball.x - 0.5)).toBeLessThan(0.01);
      expect(Math.abs(ball.y - 0.5)).toBeLessThan(0.01);
      expect(across).toBeGreaterThanOrEqual(2 * cam.carry.sideYds * 0.9);
    }
  });
});

describe('held sideways: the carrier carryAtX across, not at the edge over the pad', () => {
  const LW = 844, LH = 390;
  const camL = { ...cam, landscapeSideline: true, band: { ...cam.band, sideLeadPerMps: 0 } };
  const ix = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'run');
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, ix);
  let s: PlayState = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  s = step(s, [{ type: 'snap' }], config);
  const rows: { x1: number }[] = [];
  const restX = (input: CameraShot, p: P) => {
    const rigCfg = rigConfig(BROADCAST, cam.rig) as { frame: Record<string, number> };
    if (input.frameTight !== undefined) rigCfg.frame['tight'] = input.frameTight;
    const rig = createBroadcast({ variant: 'sideline', cfg: rigCfg });
    let shot = rig.update(input, 1 / 30);
    for (let k = 0; k < 300; k++) shot = rig.update(input, 1 / 30);
    return screenAcross(shot, p, LW / LH)!;
  };
  for (let k = 0; k < 120 && s.phase === 'live'; k++) {
    s = step(s, [], config);
    const view = renderView(s, config);
    if (!isCarry(view) || k % 10) continue;
    const framing = { view, prev: null, offense: 0 as const, routePoints: [], ballTarget: null, size, yardM, tickMs: config.sim.tickMs };
    const plain = cameraInput(framing, camL, LW / LH);
    const fitted = fitCarry(plain, framing, camL);
    const c = view.players.find((p) => p.id === view.ball.carrierId)!;
    const w = toWorld(c.pos, 1, 0, size, yardM);
    rows.push({ x1: restX(fitted, w) });
  }
  it('the fit holds him at carryAtX', () => {
    expect(rows.length).toBeGreaterThan(2);
    for (const { x1 } of rows) expect(Math.abs(x1 - cam.band.carryAtX!)).toBeLessThan(0.03);
  });
});
