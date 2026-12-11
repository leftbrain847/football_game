/**
 * The camera as the player's own view (J, 2026-12-11: "Camera should just be zoomed and dragged pre-snap like it will be
 * in replay; post-snap the angle remains the same and the distance only zooms if a very specific action happens (zoom
 * after catch etc). And then the next snap starts back where they'd left the prior. Perhaps a run default and a pass
 * default could be set."). Pure: no clock, no storage, no screen. The same model the reel editor's camera track will
 * use: a camera on a sphere round a focal point on the field.
 *
 * - A `UserView` is how far (`zoom`: the broadcast camera's distance times this), which way round (`yawDeg`, 0 straight
 *   behind the offense) and how steep (`tiltDeg`, added to the broadcast camera's elevation for this orientation) the
 *   camera sits round the focal point, and where the focal point is (`panYds`, from the line under the ball, in the
 *   anchor: the line or the QB's snap spot), and where on the screen the focal point sits (`screenY`). Its defaults
 *   (`CameraConfig.view.defaults`) are the TV broadcast camera (`broadcast`) framed for each kind of play: a pass with
 *   the QB near the bottom middle (flick-to-throw starts from him), a run a little closer with the bottom corners
 *   clear for the run thumbs (`view.thumbCorners`).
 * - Before the snap the player sets it (`zoomView`, `orbitView`, `panView`, all held inside `view.limits`).
 * - At the snap it is frozen for the play (`startPlay`): the angle never changes until the whistle; the focal point
 *   follows the ball once it is `modes.wide.followPastYds` past the line; the distance changes only on one of the
 *   `view.triggers` events (`onPlayEvent`: a catch zooms in on the carrier).
 * - After the whistle the next snap starts from the view the player left for that kind of play (`rememberView`), not a
 *   reset: a run and a pass each keep their own.
 */
import type { RenderView, Team, Vec } from '../../engine/src';
import { broadcastGeometry, standsClearM } from './camera';
import type { CameraConfig } from './config';
import { attackSign, toWorld, type FieldSize } from './frame';

export interface UserView {
  /** The broadcast camera's distance times this (1: the TV camera; under 1, closer). */
  zoom: number;
  /** Degrees round the focal point from straight behind the offense (+: toward the offense's right). */
  yawDeg: number;
  /** Degrees added to the broadcast camera's elevation (+: steeper, more from above). */
  tiltDeg: number;
  /** The focal point's offset from its anchor (yards, the offense's frame: x across, y downfield). */
  panYds: Vec;
  /** What the focal point is anchored on: the line under the ball, or the QB at the snap spot (the ball in his hands). */
  anchor: ViewAnchor;
  /** Where the focal point sits down the screen (0 top - 1 bottom); null: the broadcast camera's `losAt`. */
  screenY: number | null;
}

export const VIEW_ANCHORS = ['line', 'qb'] as const;
export type ViewAnchor = (typeof VIEW_ANCHORS)[number];

export type PlayKind = 'run' | 'pass';
/** The two remembered views (`rememberView`). */
export type CameraViews = Record<PlayKind, UserView>;

/** The events that may change the distance during a play (`view.triggers`). */
export const VIEW_EVENTS = ['catch'] as const;
export type ViewEvent = (typeof VIEW_EVENTS)[number];

/** The two views a device starts with: the config's defaults. */
export function defaultViews(cfg: CameraConfig): CameraViews {
  const d = cfg.view.defaults;
  return { run: copyView(d.run), pass: copyView(d.pass) };
}

const copyView = (v: UserView): UserView => ({ zoom: v.zoom, yawDeg: v.yawDeg, tiltDeg: v.tiltDeg, panYds: { x: v.panYds.x, y: v.panYds.y }, anchor: v.anchor, screenY: v.screenY });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A view held inside `view.limits` (anything not a finite number: the default's). */
export function clampView(v: UserView, cfg: CameraConfig, fallback: UserView = cfg.view.defaults.pass): UserView {
  const L = cfg.view.limits;
  const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
  return {
    zoom: clamp(num(v?.zoom, fallback.zoom), L.zoom[0], L.zoom[1]),
    yawDeg: clamp(num(v?.yawDeg, fallback.yawDeg), -L.yawDeg, L.yawDeg),
    tiltDeg: clamp(num(v?.tiltDeg, fallback.tiltDeg), L.tiltDeg[0], L.tiltDeg[1]),
    panYds: { x: clamp(num(v?.panYds?.x, fallback.panYds.x), -L.panYds, L.panYds), y: clamp(num(v?.panYds?.y, fallback.panYds.y), -L.panYds, L.panYds) },
    anchor: (VIEW_ANCHORS as readonly unknown[]).includes(v?.anchor) ? v.anchor : fallback.anchor,
    screenY: v?.screenY === null ? null : clamp(num(v?.screenY, fallback.screenY ?? 0.5), L.screenY[0], L.screenY[1]),
  };
}

/** Two remembered views read back from storage (anything broken: that kind's default). */
export function parseViews(raw: unknown, cfg: CameraConfig): CameraViews {
  const d = defaultViews(cfg);
  const r = raw && typeof raw === 'object' ? (raw as Partial<Record<PlayKind, UserView>>) : {};
  return { run: r.run ? clampView(r.run, cfg, d.run) : d.run, pass: r.pass ? clampView(r.pass, cfg, d.pass) : d.pass };
}

/**
 * The camera choices as views (Wide and Tight, `withCameraMode`): the broadcast camera on the line, the line `losAt`
 * down; Tight from `modes.tight.distK` of the distance. The screen keeps its own Auto/Wide/Tight shots until the views
 * are wired (docs/areas/game_screen.md); these say what each would set.
 */
export function presetView(mode: 'wide' | 'tight', cfg: CameraConfig): UserView {
  return { zoom: mode === 'tight' ? cfg.modes.tight.distK : 1, yawDeg: 0, tiltDeg: 0, panYds: { x: 0, y: 0 }, anchor: 'line', screenY: null };
}

/** Pinch: the distance times `1 / scale` (fingers apart, `scale` > 1: closer). */
export function zoomView(v: UserView, scale: number, cfg: CameraConfig): UserView {
  return clampView({ ...v, zoom: v.zoom / Math.max(1e-3, scale) }, cfg, v);
}

/** Orbit: round the focal point and up or down, in degrees. */
export function orbitView(v: UserView, dYawDeg: number, dTiltDeg: number, cfg: CameraConfig): UserView {
  return clampView({ ...v, yawDeg: v.yawDeg + dYawDeg, tiltDeg: v.tiltDeg + dTiltDeg }, cfg, v);
}

/** Drag: the focal point moved on the field (yards, the offense's frame). */
export function panView(v: UserView, dx: number, dy: number, cfg: CameraConfig): UserView {
  return clampView({ ...v, panYds: { x: v.panYds.x + dx, y: v.panYds.y + dy } }, cfg, v);
}

/** The view the next snap of this kind starts from, once the player has left `left` (the views are not reset). */
export function rememberView(views: CameraViews, kind: PlayKind, left: UserView, cfg: CameraConfig): CameraViews {
  return { ...views, [kind]: clampView(left, cfg, views[kind]) };
}

/** A play's camera: the view frozen at the snap, where the snap was, the distance factor the play's events have set, and on whom. */
export interface PlayCamera {
  view: UserView;
  /** The QB's spot at the snap (the ball in his hands; the offense's frame, yards): a `qb` view's anchor all play. */
  snap: Vec | null;
  /** The frozen view's distance times this (1 until a trigger). */
  zoom: number;
  /** Framed on the ball carrier (a catch), not the line or the ball. */
  onCarrier: boolean;
}

/** At the snap: the view is frozen for the play, and the snap spot (the ball before the snap) kept. */
export function startPlay(view: UserView, snap: Vec | null = null): PlayCamera {
  return { view: copyView(view), snap: snap ? { x: snap.x, y: snap.y } : null, zoom: 1, onCarrier: false };
}

/** An event during the play: only one of `view.triggers` changes anything, and only the distance (and on whom). */
export function onPlayEvent(pc: PlayCamera, ev: ViewEvent, cfg: CameraConfig): PlayCamera {
  const t = cfg.view.triggers[ev];
  return t ? { ...pc, zoom: t.zoom, onCarrier: t.onCarrier } : pc;
}

/**
 * The focal point (the offense's frame, yards), plus the view's pan: its anchor (the line under the ball, or the QB's
 * spot: `snap`, else the ball before the snap), level with the ball once it is `modes.wide.followPastYds` past that
 * (on the carrier after a trigger that says so).
 */
export function focalPoint(view: Pick<RenderView, 'losY' | 'ball' | 'players' | 'phase'>, v: UserView, cfg: CameraConfig, onCarrier = false, snap: Vec | null = null): Vec {
  const carrier = onCarrier ? view.players.find((p) => p.id === view.ball.carrierId) : undefined;
  const base = v.anchor === 'qb' ? (snap ?? (view.phase === 'presnap' ? view.ball.pos : { x: view.ball.pos.x, y: view.losY - cfg.view.qbBehindYds })) : { x: view.ball.pos.x, y: view.losY };
  const at = carrier ? carrier.pos : { x: base.x, y: Math.max(base.y, view.ball.pos.y - cfg.modes.wide.followPastYds) };
  return { x: at.x + v.panYds.x, y: at.y + v.panYds.y };
}

type P3 = { x: number; y: number; z: number };

/**
 * The camera for a view (world metres, vertical fov in degrees), at rest: on the sphere round `focal` (the offense's
 * frame, yards), `distM` times `zoom` away at the orientation's `elevDeg` plus `tiltDeg`, `yawDeg` round from behind,
 * brought in along the same line if the stands behind the end line would be in the way (`standsClearM`). The lens is
 * fixed (the broadcast camera's: `acrossYds` across at `distM`), so zooming moves the camera; the focal point sits
 * `screenY` of the way down the screen (null: `losAt`).
 */
export function viewCamera(v: UserView, focal: Vec, cfg: CameraConfig, aspect: number, offense: Team, size: FieldSize, yardM: number): { pos: P3; look: P3; fov: number } {
  const G = broadcastGeometry(cfg, aspect);
  const R = Math.PI / 180, elev = G.elevDeg + v.tiltDeg;
  const f = toWorld(focal, 0, offense, size, yardM);
  const d = Math.min(G.distM * v.zoom, standsClearM(cfg, focal.y * yardM, elev));
  const s = attackSign(offense);
  // Behind the offense is -s along z; yaw turns that toward the offense's right (world -s x).
  const hd = d * Math.cos(elev * R), yaw = v.yawDeg * R;
  const pos = { x: f.x - s * hd * Math.sin(yaw), y: f.y + d * Math.sin(elev * R), z: f.z - s * hd * Math.cos(yaw) };
  // The lens: `acrossYds` across at the broadcast distance, the focal point `screenY` down (the look tilted up from it).
  const half = (G.acrossYds * yardM) / 2;
  let t = 0, up = 0;
  for (let k = 0; k < 3; k++) {
    t = half / (G.distM * Math.cos(up)) / aspect;
    up = Math.atan(((v.screenY ?? G.losAt) - 0.5) * 2 * t);
  }
  const fov = (2 * Math.atan(t) * 180) / Math.PI;
  const dir = { x: (f.x - pos.x) / d, y: (f.y - pos.y) / d, z: (f.z - pos.z) / d };
  const pitch = Math.asin(-dir.y) - up, hz = Math.hypot(dir.x, dir.z) || 1;
  const look = { x: pos.x + (dir.x / hz) * Math.cos(pitch) * d, y: pos.y - Math.sin(pitch) * d, z: pos.z + (dir.z / hz) * Math.cos(pitch) * d };
  return { pos, look, fov };
}
