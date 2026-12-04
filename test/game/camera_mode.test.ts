import { describe, expect, it } from 'vitest';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type PlayerInput, type PlayState, type RenderView } from '../../engine/src';
import { boxOf, CAMERA_MODES, cameraInput, DEFAULT_SCREEN, isCarry, rigConfig, toWorld, withCameraMode, YOU_PLAY, type CameraMode, type FramingInput } from '../../src/game';

const cam = DEFAULT_SCREEN.camera;
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
const SETUP = { seed: 7, down: 1, distance: 10, yardsToGoal: 60 };
const PORTRAIT = 390 / 844;
const size = { widthYds: 53.33, totalYds: 120 };
const feed = (s: PlayState, ...ticks: PlayerInput[][]) => ticks.reduce((st, i) => step(st, i, cfg), s);
const input = (view: RenderView): FramingInput => ({ view, prev: null, offense: 0, routePoints: [], ballTarget: null, size, yardM: 0.9144, tickMs: 50 });
type P3 = { x: number; y: number; z: number };

/** The settled shot for a view in a mode, placed as the screen places it. */
function settle(view: RenderView, mode: CameraMode): { pos: P3; look: P3; fov: number } {
  const i = input(view);
  const shot = withCameraMode(cameraInput(i, cam, PORTRAIT), mode, i, cam);
  const rc = rigConfig(BROADCAST, cam.rig) as { behind: Record<string, number>; frame: Record<string, number> };
  rc.behind['ahead'] = shot.ahead;
  if (shot.behind) { rc.behind['back'] = shot.behind.back; rc.behind['height'] = shot.behind.height; }
  if (shot.frameTight !== undefined) rc.frame['tight'] = shot.frameTight;
  const rig = createBroadcast({ variant: 'behind', cfg: rc });
  rig.snap();
  return rig.update(shot, 1 / 60);
}

/** How much field the shot shows: half the frame's height at the look point (metres). */
const span = (view: RenderView, mode: CameraMode) => {
  const s = settle(view, mode);
  return Math.hypot(s.pos.x - s.look.x, s.pos.y - s.look.y, s.pos.z - s.look.z) * Math.tan((s.fov * Math.PI) / 360);
};

/** Points on screen: x and y from -1 to 1 (the camera's own projection). */
function project(s: { pos: P3; look: P3; fov: number }, pts: P3[]): { x: number; y: number }[] {
  const sub = (a: P3, b: P3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const dot = (a: P3, b: P3) => a.x * b.x + a.y * b.y + a.z * b.z;
  const norm = (a: P3) => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };
  const cross = (a: P3, b: P3) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const f = norm(sub(s.look, s.pos)), r = norm(cross(f, { x: 0, y: 1, z: 0 })), u = cross(r, f);
  const t = Math.tan((s.fov * Math.PI) / 360);
  return pts.map((p) => { const d = sub(p, s.pos), z = dot(d, f); return { x: dot(d, r) / z / (t * PORTRAIT), y: dot(d, u) / z / t }; });
}

describe('camera choice (Tight, Wide, Auto)', () => {
  const presnap = renderView(feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }]), cfg);
  let s = feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'power' }], [{ type: 'snap' }]);
  while (s.phase === 'live' && !isCarry(renderView(s, cfg))) s = step(s, [], cfg);
  s = feed(s, ...Array.from({ length: 6 }, () => []));
  const run = renderView(s, cfg);

  it('Auto is the shot unchanged', () => {
    for (const v of [presnap, run]) expect(withCameraMode(cameraInput(input(v), cam, PORTRAIT), 'auto', input(v), cam)).toEqual(cameraInput(input(v), cam, PORTRAIT));
  });

  const passPresnap = renderView(feed(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: 'slants' }]), cfg);

  it('Tight shows less field than Auto, and Auto no more than Wide; on a run Auto is already tight (the box, then the carrier)', () => {
    expect(isCarry(run)).toBe(true);
    for (const v of [passPresnap, presnap, run]) {
      const [tight, wide, auto] = CAMERA_MODES.map((m) => span(v, m));
      if (v === passPresnap) expect(tight).toBeLessThan(auto!);
      expect(auto).toBeLessThanOrEqual(wide! + 1e-9);
    }
  });

  it('Tight: before the snap the box (±1 yd) spans at least 70% of a 390x844 screen, centred on it', () => {
    const box = boxOf(presnap, cam);
    expect(box.length).toBeGreaterThanOrEqual(7);
    const pts = box.flatMap((p) => [{ x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }]).map((p) => toWorld(p, 1, 0, size, 0.9144));
    const on = project(settle(presnap, 'tight'), pts);
    const xs = on.map((p) => p.x), ys = on.map((p) => p.y);
    const width = (Math.max(...xs) - Math.min(...xs)) / 2;
    expect(width).toBeGreaterThanOrEqual(0.7);
    expect(width).toBeLessThanOrEqual(1);
    // On the formation: a little under the middle (the defense above it), clear of the bottom controls.
    const mid = (Math.max(...ys) + Math.min(...ys)) / 2;
    expect(mid).toBeGreaterThan(-0.55);
    expect(mid).toBeLessThan(0.1);
    expect(Math.min(...ys)).toBeGreaterThan(-0.75);
    // Auto on a run call frames the same box (J: a run zooms straight to tight), from the rig's usual spot.
    const auto = project(settle(presnap, 'auto'), pts).map((p) => p.x);
    expect((Math.max(...auto) - Math.min(...auto)) / 2).toBeGreaterThanOrEqual(0.7);
    expect((Math.max(...auto) - Math.min(...auto)) / 2).toBeLessThanOrEqual(1);
  });

  it('Tight on a carry keeps him and his nearest defenders, low and close but clear of the players; Wide keeps everyone', () => {
    const r = input(run);
    const t = withCameraMode(cameraInput(r, cam, PORTRAIT), 'tight', r, cam);
    expect(t.keep.length).toBeGreaterThanOrEqual(1);
    expect(t.keep.length).toBeLessThanOrEqual(1 + cam.modes.tight.carry.threats);
    expect(t.behind!.back).toBeGreaterThanOrEqual(cam.modes.tight.minClearM);
    expect(t.behind!.back).toBeLessThan(cam.carry.backM);
    const w = withCameraMode(cameraInput(r, cam, PORTRAIT), 'wide', r, cam);
    expect(w.zoom).toBe(cam.modes.wide.zoom);
    expect(w.keep.length).toBeGreaterThanOrEqual(run.players.length);
  });
});
