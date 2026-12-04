import { describe, expect, it } from 'vitest';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type PlayerInput, type PlayState, type RenderView } from '../../engine/src';
import { CAMERA_MODES, cameraInput, DEFAULT_SCREEN, isCarry, rigConfig, withCameraMode, YOU_PLAY, type CameraMode, type FramingInput } from '../../src/game';

const cam = DEFAULT_SCREEN.camera;
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
const SETUP = { seed: 7, down: 1, distance: 10, yardsToGoal: 60 };
const PORTRAIT = 390 / 844;
const feed = (s: PlayState, ...ticks: PlayerInput[][]) => ticks.reduce((st, i) => step(st, i, cfg), s);
const input = (view: RenderView): FramingInput => ({ view, prev: null, offense: 0, routePoints: [], ballTarget: null, size: { widthYds: 53.33, totalYds: 120 }, yardM: 0.9144, tickMs: 50 });

/** How much field the settled shot shows: half the frame's height at the look point (metres), as the screen places it. */
function span(view: RenderView, mode: CameraMode): number {
  const i = input(view);
  const shot = withCameraMode(cameraInput(i, cam, PORTRAIT), mode, i, cam);
  const rc = rigConfig(BROADCAST, cam.rig) as { behind: Record<string, number> };
  rc.behind['ahead'] = shot.ahead;
  if (shot.behind) { rc.behind['back'] = shot.behind.back; rc.behind['height'] = shot.behind.height; }
  const rig = createBroadcast({ variant: 'behind', cfg: rc });
  rig.snap();
  const s = rig.update(shot, 1 / 60);
  return Math.hypot(s.pos.x - s.look.x, s.pos.y - s.look.y, s.pos.z - s.look.z) * Math.tan((s.fov * Math.PI) / 360);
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

  it('Tight shows less field than Auto, and Auto no more than Wide, before the snap and on a run', () => {
    expect(isCarry(run)).toBe(true);
    for (const v of [presnap, run]) {
      const [tight, wide, auto] = CAMERA_MODES.map((m) => span(v, m));
      expect(tight).toBeLessThan(auto!);
      expect(auto).toBeLessThanOrEqual(wide! + 1e-9);
    }
  });

  it('Tight keeps the box before the snap and stays clamped on a carry; Wide keeps everyone', () => {
    const i = input(presnap);
    const tight = withCameraMode(cameraInput(i, cam, PORTRAIT), 'tight', i, cam);
    expect(tight.keep.length).toBeGreaterThanOrEqual(6);
    expect(tight.keep.length).toBeLessThan(presnap.players.length);
    expect(tight.zoom).toBeLessThanOrEqual(1);
    const r = input(run);
    const t = withCameraMode(cameraInput(r, cam, PORTRAIT), 'tight', r, cam);
    expect(t.behind!.back).toBeGreaterThanOrEqual(cam.modes.tight.minBackM);
    expect(t.behind!.height).toBeGreaterThanOrEqual(cam.modes.tight.minHeightM);
    const w = withCameraMode(cameraInput(r, cam, PORTRAIT), 'wide', r, cam);
    expect(w.zoom).toBe(cam.modes.wide.zoom);
    expect(w.keep.length).toBeGreaterThanOrEqual(run.players.length);
  });
});
