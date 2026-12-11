// Tight and Wide held sideways (J, 2026-12-11, his iPhone Home Screen app at 932 x 430): Wide is the TV all-22 view
// behind the offense, Tight keeps the whole offense and the box defenders between the score bar and the controls.
// The camera runs as the screen runs it (framing, mode, aim, the rig with its springs, the ball-centering loop), from
// the formation through the play; upright both stay as they were.
// CLASSIC: main's test for the camera before the TV camera (#253), restored unchanged but for running it with
// `style: 'classic'` through the camera interface (src/game/camera.ts) and reading Classic's own config.
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type RenderView } from '../../engine/src';
import { routeLines } from '../../src/client/game/diagram';
import { aimShot, ballTrimStep, cameraInput, catchDots, DEFAULT_CONTROLS, DEFAULT_SCREEN, NO_OFFSET, rigConfig, rigFor, shotVariant, withCameraStyle, toWorld, withCameraMode, type CameraMode, type CameraShot, type FramingInput, type GroundOffset } from '../../src/game';
import { CLASSIC_CAMERA } from '../../src/game/camera_classic_config';
import { projector } from './screen_camera_harness';

const size = { widthYds: 53.33, totalYds: 120 };
const yardM = DEFAULT_SCREEN.yardM;
const cam = withCameraStyle(DEFAULT_SCREEN.camera, 'classic');
const CC = CLASSIC_CAMERA;
const PHONE = { w: 932, h: 430 };

interface Snap {
  phase: RenderView['phase'];
  shot: CameraShot;
  /** Screen height (0 top - 1 bottom) of the line of scrimmage under the ball. */
  los: number;
  /** Yards of ground seen behind the line (bottom edge) and past it (top edge), down the ball's line. */
  behind: number;
  ahead: number;
  /** The sidelines across the screen at the line (0 left - 1 right). */
  sides: [number, number];
  /** Median player height (share of the screen's). */
  playerH: number;
  /** Each player's feet on the screen (0..1 both ways), with his side and role. */
  players: { x: number; y: number; side: string; role: string; dy: number; dx: number }[];
  trim: GroundOffset;
}

function frames(playId: string, mode: CameraMode, screen = PHONE, seed = 3): Snap[] {
  const config = resolveConfig(DEFAULT_GAME_CONFIG);
  let s = step(createPlay(config, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'callPlay', playId }], config);
  const routes = s.call.type === 'pass' ? routeLines(s, config, 3).flatMap((r) => r.points) : [];
  const rigCfg = rigConfig(BROADCAST, { ease: {}, ...rigFor(cam) }) as { behind: Record<string, number>; frame: Record<string, number> };
  const rigTight = rigCfg.frame['tight']!, rigMargin = rigCfg.frame['margin']!;
  const aspect = screen.w / screen.h;
  const rig = createBroadcast({ variant: shotVariant(cam, aspect), cfg: rigCfg });
  const dtS = config.sim.tickMs / 1000 / 3;
  let prev: RenderView | null = null, trim: GroundOffset = NO_OFFSET;
  const out: Snap[] = [];
  const PRE = 60;
  for (let k = 0; k < 400; k++) {
    if (k === PRE) s = step(s, [{ type: 'snap' }], config);
    if (k > PRE && s.phase !== 'live') break;
    const view = renderView(s, config);
    const dots = s.call.type === 'pass' && s.phase === 'live' ? catchDots(s, config, DEFAULT_CONTROLS.dots).map((d) => d.at) : [];
    const framing: FramingInput = { view, prev, offense: 0, routePoints: routes, ballTarget: s.ball.status === 'inFlight' ? s.ball.to : null, size, yardM, tickMs: config.sim.tickMs, ...(dots.length ? { catchPoints: dots } : {}) };
    const moded = withCameraMode(cameraInput(framing, cam, aspect), mode, framing, cam);
    let shot = null as unknown as { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number }; fov: number };
    for (let f = 0; f < 3; f++) {
      const fit = aimShot(moded, framing, cam, trim, !!s.yac);
      rigCfg.behind['ahead'] = fit.ahead;
      rigCfg.frame['tight'] = fit.frameTight ?? rigTight;
      rigCfg.frame['margin'] = fit.margin ?? rigMargin;
      if (fit.behind) { rigCfg.behind['back'] = fit.behind.back; rigCfg.behind['height'] = fit.behind.height; }
      shot = rig.update(fit, dtS);
      trim = ballTrimStep(trim, framing, shot, dtS, cam);
    }
    if (k >= PRE - 1) {
      const at = projector(shot, screen.w, screen.h);
      const W = (p: { x: number; y: number }, h = 0) => toWorld(p, h, 0, size, yardM);
      const bx = view.ball.pos.x, los = view.losY;
      const yAt = (dy: number) => at(W({ x: bx, y: los + dy })).y / screen.h;
      let lo = -80, hi = 0;
      for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; if (yAt(m) > 1) lo = m; else hi = m; }
      let lo2 = 0, hi2 = 150;
      for (let j = 0; j < 30; j++) { const m = (lo2 + hi2) / 2, y = yAt(m); if (y >= 0 && y < 1.5) lo2 = m; else hi2 = m; }
      const players = view.players.map((p) => {
        const a = at(W(p.pos)), head = at({ ...W(p.pos), y: 1.9 });
        return { x: a.x / screen.w, y: a.y / screen.h, side: p.side, role: p.role, dy: p.pos.y - los, dx: p.pos.x - bx, h: (a.y - head.y) / screen.h };
      });
      out.push({
        phase: view.phase, shot: moded, los: yAt(0), behind: -(lo + hi) / 2, ahead: (lo2 + hi2) / 2,
        sides: [at(W({ x: 0, y: los })).x / screen.w, at(W({ x: size.widthYds, y: los })).x / screen.w],
        playerH: players.map((p) => p.h).sort((a, b) => a - b)[11]!, players, trim,
      });
    }
    prev = view;
    if (s.phase === 'live') s = step(s, [], config);
  }
  return out;
}

const onScreen = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

describe('Wide held sideways: the TV all-22 view behind the offense', () => {
  for (const play of ['fourVerticals', 'outsideZone']) {
    const f = frames(play, 'wide');
    const snap = f[0]!;
    it(`${play}: at the snap the line sits below the middle, ~12 yd behind to ~60 past it, both sidelines and players small`, () => {
      expect(snap.phase).toBe('presnap');
      expect(snap.los).toBeGreaterThan(0.55);
      expect(snap.los).toBeLessThan(0.63);
      expect(snap.behind).toBeGreaterThan(9);
      expect(snap.ahead).toBeGreaterThan(55);
      expect(snap.sides[0]).toBeGreaterThan(0.02);
      expect(snap.sides[1]).toBeLessThan(0.98);
      expect(snap.playerH).toBeGreaterThan(0.03);
      expect(snap.playerH).toBeLessThan(0.045);
    });
    it(`${play}: every player on the screen at every frame of the play`, () => {
      for (const fr of f) expect(fr.players.filter((p) => !onScreen(p))).toEqual([]);
    });
  }
  it('is held (not re-aimed at the ball) and the ball-centering loop stays at rest under it', () => {
    const f = frames('fourVerticals', 'wide');
    expect(f.every((fr) => fr.shot.held)).toBe(true);
    expect(f.every((fr) => fr.trim.x === 0 && fr.trim.z === 0)).toBe(true);
  });
});

describe('Tight held sideways: the offense and the box defenders between the score bar and the controls', () => {
  const band = CC.modes.tight.landscape.band;
  for (const play of ['outsideZone', 'fourVerticals']) {
    const snap = frames(play, 'tight')[0]!;
    it(`${play}: at the snap both widest receivers, the box defenders and the backs are on the screen, clear of the HUD`, () => {
      const kept = snap.players.filter((p) => p.side === 'offense' || (Math.abs(p.dx) <= CC.modes.tight.boxYds && p.dy <= CC.modes.tight.landscape.defDeepYds));
      expect(kept.length).toBeGreaterThan(14);
      for (const p of kept) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(1);
        expect(p.y).toBeGreaterThan(band.top);
        expect(p.y).toBeLessThan(band.bottom);
      }
      expect(snap.los).toBeGreaterThan(0.4);
      expect(snap.los).toBeLessThan(0.55);
      for (const p of snap.players.filter((q) => q.role === 'RB' || q.role === 'QB')) expect(p.y).toBeGreaterThan(snap.los);
      // Still close: players read bigger than in Wide.
      expect(snap.playerH).toBeGreaterThan(0.055);
    });
  }
  it('a carry sideways keeps the Auto carry shot (not the carrier and three tacklers from low)', () => {
    const f = frames('outsideZone', 'tight');
    const carried = f.filter((fr) => fr.phase === 'live' && fr.shot.behind?.back === CC.modes.tight.landscape.carry.backM);
    expect(carried.length).toBeGreaterThan(0);
    for (const fr of carried) expect(fr.playerH).toBeLessThan(0.2);
  });
});

describe('upright, Tight and Wide are as they were', () => {
  it('no held shot on a portrait phone', () => {
    for (const mode of ['tight', 'wide'] as const) for (const play of ['outsideZone', 'fourVerticals']) {
      expect(frames(play, mode, { w: 390, h: 844 }).some((fr) => fr.shot.held)).toBe(false);
    }
  });
});
