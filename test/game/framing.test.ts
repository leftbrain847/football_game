// The wide pass shot on a portrait phone, measured: the rig (3d_engine's, pure maths) run to rest on a real formation
// and route tree, then every point projected to the 390 x 844 screen.
import { describe, expect, it } from 'vitest';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, renderView, step, type PlayState } from '../../engine/src';
import { routeLines } from '../../src/client/game/diagram';
import { cameraInput, DEFAULT_SCREEN, rigConfig, toWorld, YOU_PLAY } from '../../src/game';

type P = { x: number; y: number; z: number };
const W = 390;
const H = 844;
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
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

function wideShot(playId: string, yardsToGoal: number) {
  const s: PlayState = step(createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal }), [{ type: 'callPlay', playId }], cfg);
  const view = renderView(s, cfg);
  const routes = routeLines(s, cfg, 3).flatMap((r) => r.points);
  const input = cameraInput({ view, prev: null, offense: 0, routePoints: routes, ballTarget: null, size, yardM, tickMs: 50 }, cam, W / H);
  const rigCfg = rigConfig(BROADCAST, cam.rig) as { behind: Record<string, number> };
  rigCfg.behind['ahead'] = input.ahead;
  // Where the camera stands is the shot's (the broadcast camera), as the screen hands it to the rig.
  if (input.behind) { rigCfg.behind['back'] = input.behind.back; rigCfg.behind['height'] = input.behind.height; }
  const rig = createBroadcast({ variant: 'behind', cfg: rigCfg });
  let shot = rig.update(input, 1 / 30);
  for (let i = 0; i < 300; i++) shot = rig.update(input, 1 / 30);
  const at = projector(shot);
  const w = (p: { x: number; y: number }, h = 0) => toWorld(p, h, 0, size, yardM);
  const losMid = { x: view.spotX, y: view.losY };
  const playerPx = at(w(losMid)).y - at(w(losMid, 1.9 / yardM)).y;
  return { at, w, view, routes, playerPx };
}

describe('the pass shot (the 22 and their routes) on a portrait phone', () => {
  for (const [playId, ytg] of [['fourVerticals', 75], ['smash', 50], ['slants', 30]] as const) {
    it(`${playId} from ${100 - ytg}: the whole route tree in frame, the players stood up`, () => {
      const { at, w, view, routes, playerPx } = wideShot(playId, ytg);
      for (const p of [...routes, ...view.players.filter((q) => q.side === 'offense').map((q) => q.pos)]) {
        const q = at(w(p));
        expect(q.x).toBeGreaterThanOrEqual(0);
        expect(q.x).toBeLessThanOrEqual(W);
        // Below the score bug, above the bottom controls.
        expect(q.y).toBeGreaterThan(110);
        expect(q.y).toBeLessThan(H - 110);
      }
      // A 1.9 m player at the line reads at least 11 px tall (8.3-9.2 with the old, steeper camera; 11.5 before the frame took all 22 and a margin).
      expect(playerPx).toBeGreaterThanOrEqual(11);
      // From your own half the far stands stay up under the score bug: the end line is in the top quarter of the screen.
      if (ytg >= 50) expect(at(w({ x: view.spotX, y: 120 })).y).toBeLessThan(H / 4);
    });
  }

  it('rig overrides lay over BROADCAST section by section', () => {
    const merged = rigConfig(BROADCAST, { frame: { margin: 1.01 } }) as typeof BROADCAST & { frame: Record<string, number> };
    expect(merged.frame.margin).toBe(1.01);
    expect(merged.frame.tight).toBe((BROADCAST as { frame: Record<string, number> }).frame.tight);
    expect(merged.behind).toEqual((BROADCAST as Record<string, unknown>).behind);
  });
});
