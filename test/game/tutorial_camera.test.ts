// The tutorial's camera on a portrait phone, measured: each lesson's own lineup (a QB and one receiver, twice; two receivers and a corner;
// a back and four tacklers), called and snapped as the lesson does it, run through the real framing rule and 3d_engine's
// rig to rest, then every point projected to the 390 x 844 screen.
import { describe, expect, it } from 'vitest';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { createPlay, renderView, step, type PlayState } from '../../engine/src';
import { routeLines } from '../../src/client/game/diagram';
import { cameraInput, centerOnBall, isCarry, DEFAULT_SCREEN, DEFAULT_TUTORIAL, lessonKeep, lessonPlay, rigConfig, toWorld, type ScreenBand } from '../../src/game';

type P = { x: number; y: number; z: number };
const W = 390;
const H = 844;
const size = { widthYds: 53.33, totalYds: 120 };
const yardM = DEFAULT_SCREEN.yardM;
const cam = DEFAULT_SCREEN.camera;

const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P, b: P): P => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: P): P => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
function projector(shot: { pos: P; look: P; fov: number }) {
  const f = norm(sub(shot.look, shot.pos));
  const r = norm(cross(f, { x: 0, y: 1, z: 0 }));
  const u = cross(r, f);
  const t = Math.tan((shot.fov * Math.PI) / 360);
  return (p: P) => {
    const d = sub(p, shot.pos);
    const z = dot(d, f);
    return { x: W / 2 + (dot(d, r) / z / (t * (W / H))) * (W / 2), y: H / 2 - (dot(d, u) / z / t) * (H / 2) };
  };
}

// The free band on a 390 x 844 phone in the tutorial: under the lesson card (it ends near 170 px), over the dial (its top near 690 px).
const BAND: ScreenBand = { top: 175 / H, bottom: 690 / H };

/** A lesson's shot `ticks` into the play (0: just snapped), with the rig run to rest. */
function lessonShot(i: number, ticks: number, band: ScreenBand | undefined = BAND) {
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, i);
  let s: PlayState = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  const routes = routeLines(s, config, 3).flatMap((r) => r.points);
  s = step(s, [{ type: 'snap' }], config);
  for (let k = 0; k < ticks; k++) s = step(s, [], config);
  const view = renderView(s, config);
  const keep = lessonKeep(lesson, view);
  const framing = { view, prev: null, offense: 0 as const, routePoints: view.playType === 'pass' ? routes : [], ballTarget: null, size, yardM, tickMs: config.sim.tickMs, keep, ...(band ? { band } : {}) };
  // As the screen hands it to the rig: the ball in the middle (`centerOnBall`), the fit grown to clear the lesson card.
  const input = centerOnBall(cameraInput(framing, cam, W / H), framing, cam);
  const rigCfg = rigConfig(BROADCAST, cam.rig) as { behind: Record<string, number>; frame: Record<string, number> };
  rigCfg.behind['ahead'] = input.ahead;
  if (input.frameTight !== undefined) rigCfg.frame['tight'] = input.frameTight;
  if (input.margin !== undefined) rigCfg.frame['margin'] = input.margin;
  if (input.behind) {
    rigCfg.behind['back'] = input.behind.back;
    rigCfg.behind['height'] = input.behind.height;
  }
  const rig = createBroadcast({ variant: 'behind', cfg: rigCfg });
  let shot = rig.update(input, 1 / 30);
  for (let k = 0; k < 300; k++) shot = rig.update(input, 1 / 30);
  const at = projector(shot);
  const w = (p: { x: number; y: number }, h = 0) => toWorld(p, h, 0, size, yardM);
  return { at, w, view, routes, lesson, keep };
}

describe('the tutorial camera on a portrait phone', () => {
  for (const [i, l] of DEFAULT_TUTORIAL.lessons.entries()) {
    for (const ticks of [0, 10]) {
      it(`${l.id}, ${ticks} ticks after the snap: its players in the free band, the ball in the middle`, () => {
        const { at, w, view, keep } = lessonShot(i, ticks);
        // Once the back has it, the carry shot takes over: not this test's (test/game/carry_thumb.test.ts).
        if (isCarry(view)) return expect(l.id).toBe('run');
        const kept = view.players.filter((p) => keep.some((k) => k.x === p.pos.x && k.y === p.pos.y));
        // the passing lessons keep everyone; the run keeps the back, the QB and the first tackler (the rest are 35+ yards out).
        expect(kept.length).toBe(l.frameYds === null ? view.players.length : view.players.filter((p) => p.pos.y <= view.losY + l.frameYds!).length);
        expect(kept.some((p) => p.side === 'defense') || l.id === 'throw' || l.id === 'in').toBe(true);
        const pts = kept.map((p) => at(w(p.pos, 1)));
        for (const q of pts) {
          expect(q.x).toBeGreaterThanOrEqual(8);
          expect(q.x).toBeLessThanOrEqual(W - 8);
          expect(q.y).toBeGreaterThanOrEqual(BAND.top * H);
          expect(q.y).toBeLessThanOrEqual(BAND.bottom * H);
        }
        // J (2026-12-06): the ball in the middle of the screen (it replaced the players' box centered in the band).
        const ball = at(w(view.ball.pos, view.ball.height));
        expect(Math.abs(ball.x - W / 2)).toBeLessThan(W * 0.02);
        expect(Math.abs(ball.y - H / 2)).toBeLessThan(H * 0.02);
      });
    }
  }

  it('without a band (games), the framing rule leaves the margin and look-ahead to the rig', () => {
    const { view } = lessonShot(2, 0, undefined);
    const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, 2);
    const s = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
    const input = cameraInput({ view: renderView(s, config), prev: null, offense: 0, routePoints: [], ballTarget: null, size, yardM, tickMs: 50 }, cam, W / H);
    expect(input.margin).toBeUndefined();
    expect(input.ahead).toBe(cam.aheadM.routes);
    expect(view.players.length).toBe(4);
  });
});
