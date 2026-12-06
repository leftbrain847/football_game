// The game screen's camera, tick by tick, as screen.ts runs it (not at rest): the framing rule (`cameraInput`), the
// ball centered (`aimShot`, closed by `ballTrimStep`), 3d_engine's broadcast rig with its springs and dead zone and the screen's quick ease, then
// every point projected to a 390 x 844 phone. Used by test/game/carry_frame.test.ts and test/game/throw_dots.test.ts.
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { renderView, step, type PlayerInput, type PlayState, type RenderView, type ResolvedConfig } from '../../engine/src';
import { routeLines } from '../../src/client/game/diagram';
import { aimShot, ballTrimStep, cameraInput, catchDots, DEFAULT_CONTROLS, DEFAULT_SCREEN, NO_OFFSET, rigConfig, shotVariant, toWorld, withCameraMode, type CameraConfig, type CameraMode, type FramingInput, type GroundOffset, type ScreenBand } from '../../src/game';

type P = { x: number; y: number; z: number };
export const W = 390;
export const H = 844;
const size = { widthYds: 53.33, totalYds: 120 };
const yardM = DEFAULT_SCREEN.yardM;

const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P, b: P): P => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: P): P => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
export function projector(shot: { pos: P; look: P; fov: number }, w = W, h = H) {
  const f = norm(sub(shot.look, shot.pos));
  const r = norm(cross(f, { x: 0, y: 1, z: 0 }));
  const u = cross(r, f);
  const t = Math.tan((shot.fov * Math.PI) / 360);
  return (p: P) => {
    const d = sub(p, shot.pos);
    const z = dot(d, f);
    return { x: w / 2 + (dot(d, r) / z / (t * (w / h))) * (w / 2), y: h / 2 - (dot(d, u) / z / t) * (h / 2) };
  };
}

export interface Frame {
  view: RenderView;
  /** The carrier's screen spot (px), when someone carries. */
  carrier: { x: number; y: number } | null;
  /** Each catch dot's screen spot (px), before the throw. */
  dots: { x: number; y: number }[];
  /** The ball's screen spot (px). */
  ball: { x: number; y: number };
  /** While someone carries: each defender within `nearYds` of the carrier (not down), on screen or not. */
  near: { x: number; y: number; on: boolean }[];
  /** The ground seen across the screen at the ball's depth (yards). */
  acrossYds: number;
  /** The screen spot of the point 10 yd downfield of the ball (px): which way is downfield on the screen. */
  up: { x: number; y: number };
}

export interface RunOpts {
  config: ResolvedConfig;
  /** The play, called (presnap). */
  state: PlayState;
  band: ScreenBand;
  /** Inputs for tick k after the snap (none: no input). */
  inputs?: (k: number, s: PlayState) => PlayerInput[];
  /** Extra kept points (the tutorial's lesson players). */
  keep?: (view: RenderView) => { x: number; y: number }[];
  /** The tutorial before the fix: the dots added to `keep`. */
  keepDots?: boolean;
  /** Feed the catch dots to the framing (the fix) or not (as before). */
  dotsInFrame?: boolean;
  /** Close the ball-centering loop (`ballTrimStep`), as the screen does (default on). */
  trim?: boolean;
  cam?: CameraConfig;
  mode?: CameraMode;
  maxTicks?: number;
  /** Screen frames drawn per sim tick. */
  framesPerTick?: number;
  /** The screen (CSS px): portrait 390 x 844 unless given; wider than tall is the sideline camera only with `cam.landscapeSideline`. */
  screen?: { w: number; h: number };
  /** Defenders this close to the carrier (yards) are listed in `Frame.near`. */
  nearYds?: number;
}

/** Snap the play and run it to the whistle, drawing every frame as the screen does. */
export function runScreenCamera(o: RunOpts): Frame[] {
  const cam = o.cam ?? DEFAULT_SCREEN.camera;
  const config = o.config;
  const routes = o.state.call.type === 'pass' ? routeLines(o.state, config, 3).flatMap((r) => r.points) : [];
  const rigCfg = rigConfig(BROADCAST, { ease: {}, ...cam.rig }) as { behind: Record<string, number>; frame: Record<string, number>; ease: Record<string, number> };
  const rigTight = rigCfg.frame['tight']!;
  const rigMargin = rigCfg.frame['margin']!;
  const rigEase = { ...rigCfg.ease };
  const sw = o.screen?.w ?? W, sh = o.screen?.h ?? H;
  const rig = createBroadcast({ variant: shotVariant(cam, sw / sh), cfg: rigCfg });
  const fpt = o.framesPerTick ?? 3;
  const dtS = config.sim.tickMs / 1000 / fpt;
  let s = step(o.state, [{ type: 'snap' }], config);
  let prev: RenderView | null = null;
  let wasQuick = false;
  let quickLeft = 0;
  let trim: GroundOffset = NO_OFFSET;
  const out: Frame[] = [];
  for (let k = 0; k < (o.maxTicks ?? 400) && s.phase === 'live'; k++) {
    const view = renderView(s, config);
    const dots = s.call.type === 'pass' ? catchDots(s, config, DEFAULT_CONTROLS.dots).map((d) => d.at) : [];
    const framing: FramingInput = {
      view, prev, offense: 0, routePoints: routes, ballTarget: s.ball.status === 'inFlight' ? s.ball.to : null, size, yardM, tickMs: config.sim.tickMs,
      ...(o.keep ? { keep: [...o.keep(view), ...(o.keepDots ? dots : [])], band: o.band } : {}),
      ...(o.dotsInFrame ? { catchPoints: dots } : {}),
    };
    const moded = withCameraMode(cameraInput(framing, cam, sw / sh), o.mode ?? 'auto', framing, cam);
    let last: Omit<Frame, 'view'> = { carrier: null, dots: [], ball: { x: 0, y: 0 }, near: [], acrossYds: 0, up: { x: 0, y: 0 } };
    for (let f = 0; f < fpt; f++) {
      const fit = aimShot(moded, framing, cam, trim, !!s.yac);
      rigCfg.behind['ahead'] = fit.ahead;
      rigCfg.frame['tight'] = fit.frameTight ?? rigTight;
      rigCfg.frame['margin'] = fit.margin ?? rigMargin;
      if (fit.behind) {
        rigCfg.behind['back'] = fit.behind.back;
        rigCfg.behind['height'] = fit.behind.height;
      }
      const quick = !!fit.quick;
      if (quick && !wasQuick) quickLeft = cam.frame.quickMs / 1000;
      wasQuick = quick;
      for (const key of Object.keys(rigEase)) rigCfg.ease[key] = quickLeft > 0 ? Math.min(rigEase[key]!, cam.frame.quickEaseS) : rigEase[key]!;
      quickLeft -= dtS;
      const shot = rig.update(fit, dtS);
      const at = projector(shot, sw, sh);
      const c = view.players.find((p) => p.id === view.ball.carrierId);
      const carrier = s.yac && c ? at(toWorld(c.pos, 1, 0, size, yardM)) : null;
      if (o.trim !== false && shotVariant(cam, sw / sh) === 'behind') trim = ballTrimStep(trim, framing, shot, dtS, cam);
      const ball = at(toWorld(view.ball.pos, view.ball.height, 0, size, yardM));
      const near = s.yac && c ? view.players.filter((p) => p.side === 'defense' && Math.hypot(p.pos.x - c.pos.x, p.pos.y - c.pos.y) <= (o.nearYds ?? 10)).map((p) => {
        const q = at(toWorld(p.pos, 1, 0, size, yardM));
        return { ...q, on: q.x >= 0 && q.x <= sw && q.y >= 0 && q.y <= sh };
      }) : [];
      const b1 = at(toWorld({ x: view.ball.pos.x + 1, y: view.ball.pos.y }, view.ball.height, 0, size, yardM));
      last = { carrier, dots: dots.map((d) => at(toWorld(d, 0, 0, size, yardM))), ball, near, acrossYds: sw / Math.max(1e-6, Math.abs(b1.x - ball.x)), up: at(toWorld({ x: view.ball.pos.x, y: view.ball.pos.y + 10 }, view.ball.height, 0, size, yardM)) };
    }
    out.push({ view, ...last });
    prev = view;
    s = step(s, o.inputs?.(k, s) ?? [], config);
  }
  return out;
}

