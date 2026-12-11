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
 * - At the snap it is frozen for the play (`startPlay`): the angle never changes until the whistle; the distance is
 *   fixed then too (`viewDistanceM`), so the camera travels with the play (downfield, away from your own stands),
 *   brought in only on a frame where the stands would be in the way (`playCamera` checks every frame: turned round, the
 *   play can carry it up to a sideline's stands); the focal point follows the ball once it is the view's `followPastYds`
 *   past the line; the distance changes only on one of the `view.triggers` events (`onPlayEvent`: a catch zooms in on
 *   the carrier, centred on him whatever the pan). `playCamera` is the camera for a frame of the play.
 * - After the whistle the next snap starts from the view the player left for that kind of play (`rememberView`), not a
 *   reset: a run and a pass each keep their own.
 */
import type { RenderView, Team, Vec } from '../../engine/src';
import { standsClear, viewBasis } from './camera';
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
  /** The focal point follows the ball once it is this many yards past the line; null: `modes.wide.followPastYds`. */
  followPastYds: number | null;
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

const copyView = (v: UserView): UserView => ({ zoom: v.zoom, yawDeg: v.yawDeg, tiltDeg: v.tiltDeg, panYds: { x: v.panYds.x, y: v.panYds.y }, anchor: v.anchor, screenY: v.screenY, followPastYds: v.followPastYds });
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
    screenY: v?.screenY === null ? null : clamp(num(v?.screenY, fallback.screenY ?? cfg.view.centerY), L.screenY[0], L.screenY[1]),
    followPastYds: v?.followPastYds === null ? null : typeof v?.followPastYds === 'number' && Number.isFinite(v.followPastYds) ? Math.max(0, v.followPastYds) : fallback.followPastYds,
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
 * down, following the ball from `modes.wide.followPastYds`; Tight from `modes.tight.distK` of the distance, following
 * it from `modes.tight.followPastYds`. The screen keeps its own Auto/Wide/Tight shots until the views
 * are wired (docs/areas/game_screen.md); these say what each would set.
 */
export function presetView(mode: 'wide' | 'tight', cfg: CameraConfig): UserView {
  const tight = mode === 'tight';
  return { zoom: tight ? cfg.modes.tight.distK : 1, yawDeg: 0, tiltDeg: 0, panYds: { x: 0, y: 0 }, anchor: 'line', screenY: null, followPastYds: tight ? cfg.modes.tight.followPastYds : null };
}

/** Pinch: the distance times `1 / scale` (fingers apart, `scale` > 1: closer; not a positive number: no change). */
export function zoomView(v: UserView, scale: number, cfg: CameraConfig): UserView {
  if (!(scale > 0) || !Number.isFinite(scale)) return clampView(v, cfg, v);
  return clampView({ ...v, zoom: v.zoom / scale }, cfg, v);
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

/** A play's camera: the view frozen at the snap, its distance then, where the snap was, the distance factor the play's events have set, and on whom. */
export interface PlayCamera {
  view: UserView;
  /** The camera's distance (metres) fixed at the snap (`viewDistanceM`); null: worked out each frame (no snap seen). */
  distM: number | null;
  /** The QB's spot at the snap (the ball in his hands; the offense's frame, yards): a `qb` view's anchor all play. */
  snap: Vec | null;
  /** The frozen view's distance times this (1 until a trigger). */
  zoom: number;
  /** Framed on the ball carrier (a catch), not the line or the ball. */
  onCarrier: boolean;
}

/** At the snap: the view is frozen for the play, its distance then (`viewDistanceM`) and the snap spot (the ball before the snap) kept. */
export function startPlay(view: UserView, snap: Vec | null = null, distM: number | null = null): PlayCamera {
  return { view: copyView(view), distM, snap: snap ? { x: snap.x, y: snap.y } : null, zoom: 1, onCarrier: false };
}

/** An event during the play: only one of `view.triggers` changes anything, and only the distance (and on whom). */
export function onPlayEvent(pc: PlayCamera, ev: ViewEvent, cfg: CameraConfig): PlayCamera {
  const t = cfg.view.triggers[ev];
  return t ? { ...pc, zoom: t.zoom, onCarrier: t.onCarrier } : pc;
}

/**
 * The focal point (the offense's frame, yards): its anchor (the line under the ball, or the QB's spot: `snap`, else the
 * ball before the snap), level with the ball once it is the view's `followPastYds` past that, plus the view's pan, and
 * kept within `view.limits.fieldMarginYds` of the field. After a trigger that says so, the carrier himself (no pan:
 * the camera is on him).
 */
export function focalPoint(view: Pick<RenderView, 'losY' | 'ball' | 'players' | 'phase'>, v: UserView, cfg: CameraConfig, onCarrier = false, snap: Vec | null = null, size: FieldSize = FIELD): Vec {
  const carrier = onCarrier ? view.players.find((p) => p.id === view.ball.carrierId) : undefined;
  if (carrier) return { x: carrier.pos.x, y: carrier.pos.y };
  const base = v.anchor === 'qb' ? (snap ?? (view.phase === 'presnap' ? view.ball.pos : { x: view.ball.pos.x, y: view.losY - cfg.view.qbBehindYds })) : { x: view.ball.pos.x, y: view.losY };
  const at = { x: base.x, y: Math.max(base.y, view.ball.pos.y - (v.followPastYds ?? cfg.modes.wide.followPastYds)) };
  const m = cfg.view.limits.fieldMarginYds;
  return { x: clamp(at.x + v.panYds.x, -m, size.widthYds + m), y: clamp(at.y + v.panYds.y, -m, size.totalYds + m) };
}

/** The field as the engine plays it (yards across, end line to end line): `focalPoint`'s bounds when none are given. */
const FIELD: FieldSize = { widthYds: 160 / 3, totalYds: 120 };

type P3 = { x: number; y: number; z: number };

/** The way from the focal point to the camera on the ground (world x and z), `yawDeg` round from behind the offense (toward its right). */
function awayFrom(v: UserView, offense: Team): { x: number; z: number } {
  const s = attackSign(offense), yaw = (v.yawDeg * Math.PI) / 180;
  return { x: -s * Math.sin(yaw), z: -s * Math.cos(yaw) };
}

/**
 * How far from the focal point a view puts the camera (metres along its line of sight): the orientation's `distM`
 * times `zoom`, brought in along the same line if the stands (behind the end line or the sideline, whichever way the
 * view looks) would be in the way (`standsClear`). Worked out once at the snap (`startPlay`). Null under the Classic
 * camera (`viewBasis`): no user view there, the screen shows Wide.
 */
export function viewDistanceM(v: UserView, focal: Vec, cfg: CameraConfig, aspect: number, offense: Team, size: FieldSize, yardM: number, wantM: number | null = distanceOf(v, cfg, aspect)): number | null {
  const G = viewBasis(cfg, aspect);
  if (!G || wantM === null) return null;
  const f = toWorld(focal, 0, offense, size, yardM);
  return standsClear(cfg, { x: f.x, z: f.z, size, yardM }, awayFrom(v, offense), G.elevDeg + v.tiltDeg, wantM);
}

/** The distance a view asks for (metres): the orientation's `distM` times its `zoom`, before the stands. */
function distanceOf(v: UserView, cfg: CameraConfig, aspect: number): number | null {
  const G = viewBasis(cfg, aspect);
  return G ? G.distM * v.zoom : null;
}

/**
 * The camera for a view (world metres, vertical fov in degrees), at rest: on the sphere round `focal` (the offense's
 * frame, yards), `distM` away (absent: `viewDistanceM`) at the orientation's `elevDeg` plus `tiltDeg`, `yawDeg` round
 * from behind. The lens is fixed (the broadcast camera's: `acrossYds` across at `distM`), so zooming moves the camera;
 * the focal point sits `screenY` of the way down the screen (null: `losAt`). Null under the Classic camera
 * (`viewBasis`): a saved view falls back to Wide there.
 */
export function viewCamera(v: UserView, focal: Vec, cfg: CameraConfig, aspect: number, offense: Team, size: FieldSize, yardM: number, distM?: number | null): { pos: P3; look: P3; fov: number } | null {
  const G = viewBasis(cfg, aspect);
  if (!G) return null;
  const R = Math.PI / 180, elev = G.elevDeg + v.tiltDeg;
  const f = toWorld(focal, 0, offense, size, yardM);
  const d = distM ?? viewDistanceM(v, focal, cfg, aspect, offense, size, yardM);
  if (d === null) return null;
  const away = awayFrom(v, offense), hd = d * Math.cos(elev * R);
  const pos = { x: f.x + away.x * hd, y: f.y + d * Math.sin(elev * R), z: f.z + away.z * hd };
  // The lens: `acrossYds` across at the broadcast distance, the focal point `screenY` down (the look tilted up from it).
  const half = (G.acrossYds * yardM) / 2;
  let t = 0, up = 0;
  for (let k = 0; k < cfg.view.lensIterations; k++) {
    t = half / (G.distM * Math.cos(up)) / aspect;
    up = Math.atan(((v.screenY ?? G.losAt) - 0.5) * 2 * t);
  }
  const fov = (2 * Math.atan(t) * 180) / Math.PI;
  const dir = { x: (f.x - pos.x) / d, y: (f.y - pos.y) / d, z: (f.z - pos.z) / d };
  const pitch = Math.asin(-dir.y) - up, hz = Math.hypot(dir.x, dir.z) || 1;
  const look = { x: pos.x + (dir.x / hz) * Math.cos(pitch) * d, y: pos.y - Math.sin(pitch) * d, z: pos.z + (dir.z / hz) * Math.cos(pitch) * d };
  return { pos, look, fov };
}

/**
 * The camera for a frame of a play (`startPlay`): the frozen view round its focal point, at the distance fixed at the
 * snap times the triggers' factor, brought in along the same line on any frame where the stands would be in the way
 * (`standsClearM`, checked every frame: the focal point moves with the play); after a trigger on the carrier, centred on him (the screen's `view.centerY`, no
 * pan). Null under the Classic camera (`viewBasis`): the screen shows Wide there.
 */
export function playCamera(pc: PlayCamera, view: Pick<RenderView, 'losY' | 'ball' | 'players' | 'phase'>, cfg: CameraConfig, aspect: number, offense: Team, size: FieldSize, yardM: number): { pos: P3; look: P3; fov: number } | null {
  const focal = focalPoint(view, pc.view, cfg, pc.onCarrier, pc.snap, size);
  const onHim = pc.onCarrier && view.players.some((p) => p.id === view.ball.carrierId);
  const v = onHim ? { ...pc.view, panYds: { x: 0, y: 0 }, screenY: cfg.view.centerY } : pc.view;
  // The distance fixed at the snap (times the triggers'), brought in only where the stands would now be in the way:
  // the focal point travels with the play, and with the view turned the camera can come up on a sideline's stands.
  const want = pc.distM ?? distanceOf(pc.view, cfg, aspect);
  const d = want === null ? null : viewDistanceM(pc.view, focal, cfg, aspect, offense, size, yardM, want * pc.zoom);
  return viewCamera(v, focal, cfg, aspect, offense, size, yardM, d);
}
