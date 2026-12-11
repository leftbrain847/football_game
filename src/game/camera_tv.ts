// THE TV CAMERA (#253): the TV all-22 broadcast camera, picked by `CameraConfig.style` through src/game/camera.ts (the one
// interface; reach this file only through it). Removing it: docs/decisions/camera.md, "Classic beside TV".
/**
 * Camera rules (J's): on a run, tight on the box and then the ball carrier; on a pass, the 22 and their routes until
 * the ball is thrown, then follow the ball to its target; after the catch, tight on the carrier; after the whistle,
 * settle on the ball. The frame is always the players plus a margin, never the field's width (a sandbox's wide field
 * frames the same play the same).
 *
 * The rule itself and the camera that obeys it are 3d_engine's (kits/football/camera.js `playFraming`, src/broadcast.js
 * `createBroadcast`). This module turns the engine's `RenderView` (the offense's frame, yards) into the play the rule
 * reads (world metres, through the view flip), so the camera always sits behind the team with the ball: screen up
 * is downfield and screen right the offense's right, and the slingshot and the dial map straight onto the field.
 */
import { BROADCAST, createBroadcast } from '3d_engine/broadcast.js';
import { FOOTBALL_CAMERA, playFraming, type PlayForFraming } from '3d_engine/kits/football/camera.js';
import type { RenderView, Team, Vec } from '../../engine/src';
import type { BroadcastGeometry, CameraConfig, RigOverrides } from './config';
import { attackSign, toWorld, type FieldSize } from './frame';

export const SHOT_KINDS = ['formation', 'routes', 'ball', 'carrier', 'dead'] as const;
export type ShotKind = (typeof SHOT_KINDS)[number];

/**
 * Which shot a moment calls for (the same rule playFraming applies; named for tests and the HUD). On defense the call
 * is hidden until it shows: the formation before the snap, wide on the whole play until the ball is handed off or
 * thrown (a run doesn't zoom in on the QB at the snap), then the ball or the carrier.
 */
export function shotKind(view: Pick<RenderView, 'phase' | 'playType' | 'ball' | 'players'> & { carry?: boolean }, defense = false): ShotKind {
  if (view.phase === 'resolved') return 'dead';
  if (defense && view.phase === 'presnap') return 'formation';
  if (view.ball.status === 'inFlight') return 'ball';
  const carrier = view.players.find((p) => p.id === view.ball.carrierId);
  // A QB who tucked it and ran (a scramble) is a carrier like any other.
  const qbHasIt = !carrier || (carrier.role === 'QB' && !view.carry);
  if ((view.playType === 'pass' || defense) && qbHasIt) return 'routes';
  if (view.phase === 'presnap') return 'formation';
  return 'carrier';
}

export interface FramingInput {
  view: RenderView;
  /** The view a tick earlier (for the ball's velocity). */
  prev: RenderView | null;
  offense: Team;
  /** The route tree drawn at the snap (the offense's frame, yards). */
  routePoints: readonly Vec[];
  /** Where a pass in the air will come down, if one is. */
  ballTarget: Vec | null;
  size: FieldSize;
  yardM: number;
  tickMs: number;
  /** You're on defense: the defender you play (kept in the wide shot), or `null` for none. Absent on offense. */
  defense?: { you: Vec | null };
  /** More points the wide and box shots keep (the offense's frame, yards): the tutorial keeps its lesson's players. */
  keep?: readonly Vec[];
  /** The part of the screen left free for the play (the tutorial: under its card, over the dial). Given, the wide and
   *  box shots centre on the ball across and fit their points into it (`fitBand`); absent, the rig's own framing. */
  band?: ScreenBand;
  /** Your pass before the throw: the catch dots (where a throw now would be caught, the offense's frame, yards). The
   *  wide shot keeps them, `frame.catchPadYds` round each, so a dot never sits off the screen (J: "the throw target
   *  spots go off camera" on short slants). */
  catchPoints?: readonly Vec[];
}

/** A band of the screen, as fractions of its height (0 = the top edge). */
export interface ScreenBand {
  top: number;
  bottom: number;
}

/** The play as 3d_engine's football framing rule reads it: world metres, x and z. */
export function framingPlay(i: FramingInput, cfg: CameraConfig): PlayForFraming {
  const { view } = i;
  const w = (p: Vec, h = 0) => {
    const q = toWorld(p, h, i.offense, i.size, i.yardM);
    return { x: q.x, y: q.y, z: q.z };
  };
  const def = i.defense;
  const kind = shotKind(view, !!def);
  const carrier = view.players.find((p) => p.id === view.ball.carrierId);
  const qb = view.players.find((p) => p.role === 'QB' && p.side === 'offense');
  const receivers = view.players.filter((p) => p.side === 'offense' && (p.role === 'WR' || p.role === 'TE' || p.role === 'RB'));
  const ball = w(view.ball.pos, view.ball.height);
  const before = i.prev ? w(i.prev.ball.pos) : null;
  const perS = 1000 / i.tickMs;
  // Keep the route tree clear of the score bug and the controls: a little ground behind the line and past the routes.
  let maxY = view.losY;
  for (const p of i.routePoints) maxY = Math.max(maxY, p.y);
  const pads = [w({ x: view.spotX, y: view.losY - cfg.padBehindYds }), w({ x: view.spotX, y: maxY + cfg.padPastYds })];
  if (def) {
    // Your defense: no route tree to read (that would give their call away); keep the line, your man and the deepest defender.
    let deep = view.losY;
    for (const p of view.players) if (p.side === 'defense') deep = Math.max(deep, p.pos.y);
    pads.splice(0, 2, w({ x: view.spotX, y: view.losY - cfg.defense.padBehindYds }), w({ x: view.spotX, y: deep + cfg.defense.padPastYds }));
    if (def.you) pads.push(w(def.you));
  }
  const wide = kind === 'routes';
  return {
    phase: kind === 'dead' ? 'dead' : kind === 'formation' ? 'presnap' : 'live',
    kind: wide ? 'pass' : view.playType,
    thrown: kind === 'ball' || (view.playType === 'pass' && kind === 'carrier'),
    caught: view.playType === 'pass' && (kind === 'carrier' || (kind === 'dead' && !!carrier)),
    ball: { ...ball, vx: before ? (ball.x - before.x) * perS : 0, vz: before ? (ball.z - before.z) * perS : 0 },
    carrier: carrier ? w(carrier.pos, 1) : null,
    qb: qb ? w(qb.pos, 1) : null,
    receivers: receivers.map((p) => w(p.pos, 1)),
    route_ends: [...(def ? [] : i.routePoints.map((p) => w(p))), ...pads],
    target: i.ballTarget ? w(i.ballTarget) : null,
    players: view.players.map((p) => w(p.pos, 1)),
  };
}

/** Someone other than the passer has the ball after the snap: the back after the handoff, a receiver after the catch. */
export function isCarry(view: Pick<RenderView, 'phase' | 'ball' | 'players'> & { carry?: boolean }): boolean {
  if (view.phase !== 'live' || view.ball.status !== 'held') return false;
  const carrier = view.players.find((p) => p.id === view.ball.carrierId);
  return !!carrier && (carrier.role !== 'QB' || !!view.carry);
}

/** The carry shot's focus: the carrier, led along his run (his velocity over the last tick), in the offense's frame. */
export function carryFocus(i: FramingInput, cfg: CameraConfig): Vec | null {
  const carrier = i.view.players.find((p) => p.id === i.view.ball.carrierId);
  if (!carrier) return null;
  const before = i.prev?.players.find((p) => p.id === carrier.id);
  const perS = 1000 / i.tickMs;
  const v = before ? { x: (carrier.pos.x - before.pos.x) * perS, y: (carrier.pos.y - before.pos.y) * perS } : carrier.vel;
  let lx = v.x * cfg.carry.leadS;
  let ly = v.y * cfg.carry.leadS;
  const len = Math.hypot(lx, ly);
  if (len > cfg.carry.maxLeadYds) {
    lx *= cfg.carry.maxLeadYds / len;
    ly *= cfg.carry.maxLeadYds / len;
  }
  return { x: carrier.pos.x + lx, y: carrier.pos.y + ly };
}

/** The carry shot's threats: the nearest defenders ahead of the carrier (`carry.threats` within `carry.threatYds`), in the offense's frame. */
export function carryThreats(view: Pick<RenderView, 'players'>, carrier: Pick<RenderView['players'][number], 'pos'>, cfg: CameraConfig): Vec[] {
  const c = cfg.carry;
  if (c.threats <= 0) return [];
  return view.players
    .filter((p) => p.side === 'defense' && p.action !== 'down' && p.pos.y >= carrier.pos.y - c.behindYds)
    .map((p) => ({ pos: p.pos, d: Math.hypot(p.pos.x - carrier.pos.x, p.pos.y - carrier.pos.y) }))
    .filter((p) => p.d <= c.threatYds)
    .sort((a, b) => a.d - b.d)
    .slice(0, c.threats)
    .map((p) => p.pos);
}

/**
 * What the carry shot keeps (the offense's frame, yards): the carrier, `carry.sideYds` either side of him and
 * `carry.aheadYds` downfield of him (the least the shot shows), every defender still up within `carry.pursuitYds` of
 * him from any side (`padYds` round each), and the nearest threats ahead (`carryThreats`).
 */
export function carryKeep(view: Pick<RenderView, 'players'>, carrier: Pick<RenderView['players'][number], 'pos'>, cfg: CameraConfig): Vec[] {
  const c = cfg.carry, at = carrier.pos;
  const pursuers = view.players
    .filter((p) => p.side === 'defense' && p.action !== 'down' && Math.hypot(p.pos.x - at.x, p.pos.y - at.y) <= c.pursuitYds)
    .map((p) => p.pos);
  return [
    at, { x: at.x - c.sideYds, y: at.y }, { x: at.x + c.sideYds, y: at.y }, { x: at.x, y: at.y + c.aheadYds },
    ...widen([...pursuers, ...carryThreats(view, carrier, cfg)], cfg.frame.padYds),
  ];
}

/** The broadcast camera for this aspect (width / height): `broadcast.landscape` sideways, `broadcast.portrait` upright. */
export function broadcastGeometry(cfg: CameraConfig, aspect: number): BroadcastGeometry {
  return aspect >= cfg.modes.landscapeAspect ? cfg.broadcast.landscape : cfg.broadcast.portrait;
}

/** Where a camera's stands check starts: the point it frames (world metres, x across and z along) and the field. */
export interface StandsAt { x: number; z: number; size: FieldSize; yardM: number }

/**
 * Where the rig stands behind the play (its `behind.back` and `behind.height`, metres): the broadcast camera, the line
 * of sight at `elevDeg`, `distM` times `k` from the point it frames (`k` < 1: closer along the same line, Tight), and
 * in front of the stands behind it (`standsClearM`: `at` is the point it frames and `dir` the way the offense attacks;
 * absent, no stands are checked).
 */
export function broadcastPlace(cfg: CameraConfig, aspect: number, k = 1, at?: StandsAt & { dir: number }): { back: number; height: number } {
  const G = broadcastGeometry(cfg, aspect), e = (G.elevDeg * Math.PI) / 180;
  let d = G.distM * k;
  if (at) d = standsClearM(cfg, at, { x: 0, z: -at.dir }, G.elevDeg, d);
  return { back: d * Math.cos(e), height: d * Math.sin(e) };
}

/** The rig's place for a framing input: from the ball (`broadcastPlace`). */
function placeFor(i: FramingInput, cfg: CameraConfig, aspect: number, k = 1, on: Vec = i.view.ball.pos): { back: number; height: number } {
  const w = toWorld(on, 0, i.offense, i.size, i.yardM);
  return broadcastPlace(cfg, aspect, k, { x: w.x, z: w.z, size: i.size, yardM: i.yardM, dir: attackSign(i.offense) });
}

/** How far past the start of the stands a point is (metres; under 0: in front of them, on the field or its apron), the stands a box round the field (`cfg.stands`). */
export function standsDepthM(cfg: CameraConfig, x: number, z: number, size: FieldSize, yardM: number): number {
  const S = cfg.stands;
  return Math.max(Math.abs(z) - (size.totalYds / 2) * yardM - S.fromEndLineM, Math.abs(x) - (size.widthYds / 2) * yardM - S.fromSidelineM);
}

/** How high the stands are `s` metres past their start (`standsDepthM`): the highest tier over it, a tier's back solid behind it; 0 in front of them. */
export function standsHeightM(cfg: CameraConfig, s: number): number {
  let h = 0;
  for (const t of cfg.stands.tiers) {
    if (s < t.frontM) continue;
    h = Math.max(h, s >= t.backM ? t.topM : t.baseM + ((s - t.frontM) / Math.max(1e-6, t.backM - t.frontM)) * (t.topM - t.baseM));
  }
  return h;
}

/**
 * How far back along a line of sight `elevDeg` above the ground, from the point it frames (`at`) the way `away` points
 * (world x and z, the direction from that point to the camera), the camera can stand: `wantM` (metres along the line)
 * unless the stands get in the way first. Walking out along the line every `stepM`, the line stays `clearM` over the
 * stands (`standsHeightM`, over the crowd's heads); the camera stops `frontGapM` short of the first place it doesn't, so
 * it sits in front of a tier's front edge, not under the deck above it or among the seats. A real end-zone camera sits on
 * the stands, not in them: a play near your own goal line brings it in along the same line (the lens then widens to hold
 * the same ground).
 */
export function standsClearM(cfg: CameraConfig, at: StandsAt, away: { x: number; z: number }, elevDeg: number, wantM: number): number {
  const S = cfg.stands, e = (elevDeg * Math.PI) / 180, t = Math.tan(e), c = Math.cos(e);
  const n = Math.hypot(away.x, away.z) || 1, ux = away.x / n, uz = away.z / n;
  const far = wantM * c;
  for (let r = 0; r <= far + S.stepM; r += S.stepM) {
    const rr = Math.min(r, far);
    const s = standsDepthM(cfg, at.x + ux * rr, at.z + uz * rr, at.size, at.yardM);
    if (s >= 0 && rr * t < standsHeightM(cfg, s) + S.clearM) return Math.min(wantM, Math.max(0, rr - S.frontGapM) / c);
    if (rr >= far) break;
  }
  return wantM;
}

/** A shot for the rig. `frameTight` (metres) narrows the rig's tightest strip for this shot (absent: the rig's own);
 *  `quick`: a tight shot the rig should reach fast (`frame.quickEaseS`). */
export interface CameraShot {
  focus: { x: number; z: number };
  keep: { x: number; y?: number; z: number }[];
  zoom: number;
  dir: 1 | -1;
  aspect: number;
  ahead: number;
  behind: { back: number; height: number } | null;
  frameTight?: number;
  quick?: boolean;
  /** The rig's `frame.margin` for this shot (absent: the rig's own). */
  margin?: number;
  /** Framed where it is (the landscape Tight and Wide shots, `withCameraMode`): not re-aimed at the ball (`aimShot`). */
  held?: boolean;
}

/** Each point and a point `pad` yards either side of it across the field (the offense's frame, yards). */
const widen = (pts: readonly Vec[], pad: number): Vec[] => (pad > 0 ? pts.flatMap((p) => [{ x: p.x - pad, y: p.y }, p, { x: p.x + pad, y: p.y }]) : [...pts]);

/** The corners of the box round `pts`, `pad` yards out on every side (the offense's frame, yards). */
function boxCorners(pts: readonly Vec[], pad: number): Vec[] {
  if (!pts.length) return [];
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 }];
}

/** Everything the rig's `update` needs this frame: the rule's focus, points to keep and zoom, plus the way the play goes. */
export function cameraInput(i: FramingInput, cfg: CameraConfig, aspect: number): CameraShot {
  const dir = attackSign(i.offense);
  const kind = shotKind(i.view, !!i.defense);
  const ahead = i.defense ? cfg.defense.aheadM[kind] : cfg.aheadM[kind];
  const F = cfg.frame;
  const world = (p: Vec, h = 1) => {
    const q = toWorld(p, h, i.offense, i.size, i.yardM);
    return { x: q.x, y: q.y, z: q.z };
  };
  const carry = isCarry(i.view);
  const focus = carry ? carryFocus(i, cfg) : null;
  if (carry && focus) {
    // The carry shot: him, room either side and ahead to see who's coming, and every defender closing on him (J,
    // 2026-12-06: "camera zooms too far in post-handoff leaving no view or reaction time on side attacking defenders").
    // On defense too.
    const carrier = i.view.players.find((p) => p.id === i.view.ball.carrierId)!;
    const f = world(focus, 0);
    const keep = carryKeep(i.view, carrier, cfg).map((p) => world(p));
    return { focus: { x: f.x, z: f.z }, keep, zoom: cfg.carry.zoom, dir, aspect, ahead: i.defense ? ahead : F.carryAheadM, behind: placeFor(i, cfg, aspect) };
  }
  const play = framingPlay(i, cfg);
  if (i.defense && kind === 'routes' && i.view.phase === 'live') {
    // Live on defense, before the ball goes anywhere: between the passer and your man, closer than the whole field.
    const you = i.defense.you ? toWorld(i.defense.you, 0, i.offense, i.size, i.yardM) : null;
    const qb = play.qb ?? play.ball;
    const keep = you ? [qb, { x: you.x, y: 1, z: you.z }] : [qb];
    const mid = you ? { x: (qb.x + you.x) / 2, z: (qb.z + you.z) / 2 } : { x: qb.x, z: qb.z };
    return { focus: mid, keep, zoom: cfg.defense.liveZoom, dir, aspect, ahead, behind: placeFor(i, cfg, aspect) };
  }
  if (!i.defense && i.view.playType === 'run' && (kind === 'formation' || kind === 'carrier')) {
    // Your run, from the call until the handoff: the box, `padYds` either side, at once.
    const box = boxOf(i.view, cfg);
    if (box.length) {
      const keep = [...widen(box, F.padYds), ...(i.keep ?? [])].map((p) => world(p));
      const mid = world(boxMiddle(box), 0);
      return banded({ focus: { x: mid.x, z: mid.z }, keep, zoom: 1, dir, aspect, ahead: cfg.aheadM.formation, behind: placeFor(i, cfg, aspect), frameTight: F.frameTightM, quick: true }, i, cfg);
    }
  }
  if (kind === 'formation' || kind === 'routes') {
    // The 22 and their routes (none on defense: that would give the call away) and the pads, `marginYds` round them.
    const dots = i.defense ? [] : (i.catchPoints ?? []);
    const pts = [...i.view.players.map((p) => p.pos), ...(i.defense ? [] : i.routePoints), ...dots];
    const keep = [
      ...i.view.players.map((p) => world(p.pos)), ...(i.keep ?? []).map((p) => world(p)), ...(play.route_ends ?? []), ...boxCorners(pts, F.marginYds).map((p) => world(p, 0)),
      ...dots.flatMap((d) => boxCorners([d], F.catchPadYds)).map((p) => world(p, 0)),
    ];
    const xs = keep.map((p) => p.x), zs = keep.map((p) => p.z);
    const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
    return banded({ focus: mid, keep, zoom: 1, dir, aspect, ahead, behind: placeFor(i, cfg, aspect) }, i, cfg);
  }
  const f = playFraming(play, { ...FOOTBALL_CAMERA, lead: cfg.ballLeadS });
  return { ...f, dir, aspect, ahead, behind: placeFor(i, cfg, aspect) };
}

/** The shot the rig takes at this aspect (width / height): `variant`, where 'auto' is behind the play, or the sideline
 *  on a landscape screen only with `landscapeSideline` (J, 2026-12-06: landscape stays behind the play). */
export function shotVariant(cfg: Pick<CameraConfig, 'variant' | 'landscapeSideline'>, aspect: number): 'behind' | 'sideline' | 'endzone' {
  if (cfg.variant !== 'auto') return cfg.variant;
  return aspect >= 1 && cfg.landscapeSideline ? 'sideline' : 'behind';
}

/** The variant the screen's rig is made with: 'auto' (the rig picks by aspect) only when landscape may turn to the sideline, else the fixed shot. */
export function rigVariant(cfg: Pick<CameraConfig, 'variant' | 'landscapeSideline'>): 'auto' | 'behind' | 'sideline' | 'endzone' {
  return cfg.variant === 'auto' && !cfg.landscapeSideline ? 'behind' : cfg.variant;
}

/** `fitBand` when the input names a band (on offense) and the ball isn't centered (`centerOnBall` fits round it), else the shot as it is. */
const banded = (shot: CameraShot, i: FramingInput, cfg: CameraConfig): CameraShot => (i.band && !i.defense && !(cfg.ball.on && shotVariant(cfg, shot.aspect) === 'behind') ? fitBand(shot, i, cfg, i.band) : shot);

type P3 = { x: number; y: number; z: number };
const sub3 = (a: P3, b: P3): P3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot3 = (a: P3, b: P3) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm3 = (a: P3): P3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** Where each point lands on the screen's height (0 = top, 1 = bottom) from a camera at `pos` looking at `look` with vertical `fov` (degrees). */
export function screenHeights(shot: { pos: P3; look: P3; fov: number }, pts: readonly { x: number; y?: number; z: number }[]): number[] {
  const f = norm3(sub3(shot.look, shot.pos));
  const r = norm3({ x: -f.z, y: 0, z: f.x });
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const t = Math.tan((shot.fov * Math.PI) / 360);
  const out: number[] = [];
  for (const p of pts) {
    const d = sub3({ x: p.x, y: p.y ?? 1, z: p.z }, shot.pos);
    const z = dot3(d, f);
    if (z > 0.5) out.push(0.5 - (dot3(d, u) / z / t) * 0.5);
  }
  return out;
}

/**
 * A wide or box shot fitted into the free part of the screen (portrait, the rig's camera behind the play): centered
 * across on the ball (every kept point mirrored about it, so the QB is in the middle however lopsided the lineup), and
 * the rig's look-ahead and margin chosen so the kept points sit in the middle of `band`, at most `cfg.band.fill` of its
 * height. The rig's resting shot is pure maths (3d_engine's broadcast.js), so the fit runs it fresh for each guess.
 */
export function fitBand(shot: CameraShot, i: FramingInput, cfg: CameraConfig, band: ScreenBand): CameraShot {
  const variant = shotVariant(cfg, shot.aspect);
  if (variant !== 'behind' || !shot.keep.length) return shot;
  const B = cfg.band;
  const spot = toWorld({ x: i.view.spotX, y: i.view.losY }, 0, i.offense, i.size, i.yardM);
  const keep = [...shot.keep, ...shot.keep.map((p) => ({ ...p, x: 2 * spot.x - p.x }))];
  const focus = { x: spot.x, z: shot.focus.z };
  const base = rigConfig(BROADCAST as Record<string, Record<string, number>>, cfg.rig);
  const at = (ahead: number, margin: number) => {
    const rig = createBroadcast({
      variant: 'behind',
      cfg: { ...base, behind: { ...base['behind'], ahead, ...(shot.behind ? { back: shot.behind.back, height: shot.behind.height } : {}) }, frame: { ...base['frame'], ...(shot.frameTight !== undefined ? { tight: shot.frameTight } : {}), margin } },
    });
    const ys = screenHeights(rig.update({ focus, keep, zoom: shot.zoom, dir: shot.dir, aspect: shot.aspect }), keep);
    return { top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const mid = (band.top + band.bottom) / 2;
  const room = Math.max(0.05, band.bottom - band.top) * B.fill;
  const minMargin = base['frame']?.['margin'] ?? 1;
  // Look further ahead and the points slide down the screen: search for the look that puts their middle on the band's.
  const centre = (margin: number) => {
    let lo = B.minAheadM, hi = B.maxAheadM;
    for (let j = 0; j < 24; j++) {
      const a = (lo + hi) / 2, s = at(a, margin);
      if ((s.top + s.bottom) / 2 < mid) lo = a;
      else hi = a;
    }
    return (lo + hi) / 2;
  };
  let margin = minMargin;
  let ahead = centre(margin);
  for (let k = 0; k < B.rounds; k++) {
    // Then widen (or narrow, never under the rig's own) so they fill `fill` of the band, and centre again.
    const s = at(ahead, margin);
    margin = Math.max(minMargin, (margin * (s.bottom - s.top)) / room);
    ahead = centre(margin);
  }
  return { ...shot, focus, keep, ahead, margin };
}

/**
 * The ball in the middle of the screen (J, 2026-12-06: "ball should always be in the middle of the screen with camera
 * rotation keeping that 1 and downfield 2 as priorities"): behind the play, every shot (before the snap, in the QB's
 * hands, in the air, carried; your ball or theirs) is re-aimed so the rig looks at the ball. The rig's camera trails the
 * look across the field by `rig.behind.follow_x`, so near a sideline it turns (yaws) toward the ball instead of sliding
 * it off the middle, and the field still runs up the screen. What the shot keeps in frame is the framing rule's; the rig
 * fits its lens round the look, so they fit evenly about the ball. Pure.
 */
export function centerOnBall(shot: CameraShot, i: FramingInput, cfg: CameraConfig, trim: GroundOffset = NO_OFFSET): CameraShot {
  if (shotVariant(cfg, shot.aspect) !== 'behind' || !cfg.ball.on) return shot;
  const C = cfg.ball;
  const base = rigConfig(BROADCAST as Record<string, Record<string, number>>, cfg.rig);
  const B = base['behind']!, fr = base['frame']!;
  const place = { back: shot.behind?.back ?? B['back']!, height: shot.behind?.height ?? B['height']!, followX: B['follow_x']!, ground: fr['ground']! };
  // Seen from where the camera was last drawn (`trim.cam`), else from where the rig would put it.
  const aimAt = (v: RenderView) => {
    const ball = toWorld(v.ball.pos, v.ball.height, i.offense, i.size, i.yardM);
    return aimOnGround(ball, trim.cam ?? { x: ball.x * place.followX, y: place.height, z: ball.z - shot.dir * place.back }, place.ground);
  };
  const aim = aimAt(i.view);
  // The rig trails a moving ball (its dead zone, then its look spring): lead it by both, along the way it goes.
  let lx = 0, lz = 0;
  if (i.prev && i.prev.phase === i.view.phase) {
    const was = aimAt(i.prev), perS = 1000 / i.tickMs;
    const vx = (aim.x - was.x) * perS, vz = (aim.z - was.z) * perS, sp = Math.hypot(vx, vz);
    if (sp >= C.minMoveMps && sp <= C.maxMps) {
      lx = vx * C.leadS + (vx / sp) * C.deadZoneM;
      lz = vz * C.leadS + (vz / sp) * C.deadZoneM;
    }
  }
  // The rig's zoom pulls its center off the look toward the kept points' middle: hold zoom at 1 and give its strip the
  // width the shot's zoom asked for instead.
  const z = Math.max(0, Math.min(1, shot.zoom));
  const wide = fr['wide']!, tight = shot.frameTight ?? fr['tight']!;
  const width = wide + (tight - wide) * z;
  // The lesson card covers the top of the tutorial's screen: the even fit round the middle is grown until it clears it.
  const band = i.band && !i.defense ? Math.max(1, 0.5 / Math.max(0.05, 0.5 - i.band.top), 0.5 / Math.max(0.05, i.band.bottom - 0.5)) : 1;
  const margin = fr['margin']! * band;
  return { ...shot, focus: { x: aim.x + lx + trim.x, z: aim.z + lz + trim.z }, zoom: 1, ahead: 0, frameTight: width, margin };
}

/**
 * The frames (their `FramingInput`, the object the screen hands both `withCameraMode` and `ballTrimStep`) whose shot was
 * held: the ball-centering loop leaves them alone. Weak: a frame's input is dropped with it.
 */
const heldFrames = new WeakSet<FramingInput>();

/** A small correction on the ground (metres, world x and z), and where the camera was last drawn. */
export interface GroundOffset { x: number; z: number; cam?: P3 }
export const NO_OFFSET: GroundOffset = Object.freeze({ x: 0, z: 0 });

/** Where the line from the camera through `p` meets the look's height (`groundY`): look there and `p` is in the middle of the screen. */
export function aimOnGround(p: P3, cam: P3, groundY: number): { x: number; z: number } {
  const drop = cam.y - p.y;
  if (drop <= 0.5) return { x: p.x, z: p.z };
  const t = (cam.y - groundY) / drop;
  return { x: cam.x + (p.x - cam.x) * t, z: cam.z + (p.z - cam.z) * t };
}

/**
 * The ball-centering loop, one frame: where the rig really looked (`shot`, the frame just drawn) against where it should
 * have looked for the ball to sit in the middle moves the focus correction by `ball.trimGain` per second, within
 * `ball.maxTrimM` (the rig's springs and dead zone leave what the lead in `centerOnBall` doesn't cover). Pure but for
 * reading `heldFrames` (deterministic: the same frame input gives the same answer).
 */
export function ballTrimStep(trim: GroundOffset, i: FramingInput, shot: { pos: P3; look: P3 }, dtS: number, cfg: CameraConfig): GroundOffset {
  // A held shot (landscape Tight before the snap, landscape Wide) looks away from the ball on purpose: nothing to
  // correct, and a correction wound up there would throw the next centered shot off the ball.
  if (heldFrames.has(i)) return { x: 0, z: 0, cam: { ...shot.pos } };
  const C = cfg.ball;
  const ball = toWorld(i.view.ball.pos, i.view.ball.height, i.offense, i.size, i.yardM);
  const aim = aimOnGround(ball, shot.pos, shot.look.y);
  let x = trim.x + C.trimGain * (aim.x - shot.look.x) * dtS;
  let z = trim.z + C.trimGain * (aim.z - shot.look.z) * dtS;
  const l = Math.hypot(x, z);
  if (l > C.maxTrimM) {
    x *= C.maxTrimM / l;
    z *= C.maxTrimM / l;
  }
  return { x, z, cam: { ...shot.pos } };
}

/**
 * The shot the screen hands the rig: behind the play, the ball in the middle (`centerOnBall`); held sideways with the
 * sideline shot on, your carry placed across the screen (`fitCarry`); else the shot as it is.
 */
export function aimShot(shot: CameraShot, i: FramingInput, cfg: CameraConfig, trim: GroundOffset, yourCarry: boolean): CameraShot {
  if (shot.held) return shot;
  if (shotVariant(cfg, shot.aspect) === 'behind' && cfg.ball.on) return centerOnBall(shot, i, cfg, trim);
  return yourCarry ? fitCarry(shot, i, cfg) : shot;
}

/**
 * Your carry held sideways with the sideline shot on (`landscapeSideline`): the carrier `band.carryAtX` across
 * (`fitCarrySideline`). Behind the play the ball is centered instead (`centerOnBall`).
 */
export function fitCarry(shot: CameraShot, i: FramingInput, cfg: CameraConfig): CameraShot {
  const c = isCarry(i.view) ? i.view.players.find((p) => p.id === i.view.ball.carrierId) : undefined;
  if (!c || i.defense) return shot;
  if (shotVariant(cfg, shot.aspect) !== 'sideline') return shot;
  const carrier = toWorld(c.pos, 1, i.offense, i.size, i.yardM);
  // How fast he runs upfield (m/s): the rig trails a running man (springs and a dead zone), so the shot leads him more.
  const before = i.prev?.players.find((p) => p.id === c.id);
  const upfield = Math.max(0, (before ? (c.pos.y - before.pos.y) * (1000 / i.tickMs) : c.vel.y) * i.yardM);
  return fitCarrySideline(shot, carrier, cfg, upfield);
}

/**
 * Held sideways (the sideline camera, running across the screen): the shot's focus slid along the run so the carrier
 * stands `band.carryAtX` of the way across from the side he runs from (with the rig at rest; `sideLeadPerMps` metres
 * more per m/s he runs, for the rig's lag), the field ahead of him in view and clear of the
 * flick pad (bottom left) and the stick (bottom right). The rig's own lead put him at the screen's edge, over the pad.
 */
function fitCarrySideline(shot: CameraShot, carrier: { x: number; y: number; z: number }, cfg: CameraConfig, upfield: number): CameraShot {
  const B = cfg.band;
  if (B.carryAtX === null) return shot;
  const atX = B.carryAtX;
  const base = rigConfig(BROADCAST as Record<string, Record<string, number>>, cfg.rig);
  const rigCfg = { ...base, frame: { ...base['frame'], ...(shot.frameTight !== undefined ? { tight: shot.frameTight } : {}), ...(shot.margin !== undefined ? { margin: shot.margin } : {}) } };
  // How far across he stands (0 = the side he runs from), for the focus slid `dz` metres along the run.
  const across = (dz: number): number | null => {
    const focus = { x: shot.focus.x, z: shot.focus.z + shot.dir * dz };
    const rig = createBroadcast({ variant: 'sideline', cfg: rigCfg });
    const r = rig.update({ focus, keep: shot.keep, zoom: shot.zoom, dir: shot.dir, aspect: shot.aspect });
    const x = screenAcross(r, carrier, shot.aspect);
    if (x === null) return null;
    // Which way the run goes on the screen: where a point a few metres further along lands.
    const ahead = screenAcross(r, { ...carrier, z: carrier.z + shot.dir * 5 }, shot.aspect);
    return ahead === null ? null : ahead >= x ? x : 1 - x;
  };
  // Slide the focus further along the run and he moves back toward the side he came from.
  let lo = -B.maxAheadM, hi = B.maxAheadM;
  for (let j = 0; j < B.carrySteps; j++) {
    const m = (lo + hi) / 2, x = across(m);
    if (x === null) return shot;
    if (x > atX) lo = m;
    else hi = m;
  }
  const dz = (lo + hi) / 2 + upfield * B.sideLeadPerMps;
  return { ...shot, focus: { x: shot.focus.x, z: shot.focus.z + shot.dir * dz } };
}

/** Where a point lands across the screen (0 = left, 1 = right) from a camera at `pos` looking at `look` with vertical `fov`; null behind it. */
export function screenAcross(shot: { pos: P3; look: P3; fov: number }, p: { x: number; y?: number; z: number }, aspect: number): number | null {
  const f = norm3(sub3(shot.look, shot.pos));
  const r = norm3({ x: -f.z, y: 0, z: f.x });
  const t = Math.tan((shot.fov * Math.PI) / 360);
  const d = sub3({ x: p.x, y: p.y ?? 1, z: p.z }, shot.pos);
  const z = dot3(d, f);
  return z > 0.5 ? 0.5 + (dot3(d, r) / z / (t * aspect)) * 0.5 : null;
}

const boxMiddle = (pts: readonly Vec[]): Vec => {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
};

/** The player's camera choice: Auto is J's rule as above; Tight closer on the ball or carrier; Wide the pass shot all play. */
export const CAMERA_MODES = ['tight', 'wide', 'auto'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

/** The box before the snap: the line, the QB and the backs and TEs near the ball (the offense's frame, yards). */
export function boxOf(view: Pick<RenderView, 'players' | 'ball'>, cfg: CameraConfig): Vec[] {
  const t = cfg.modes.tight;
  const ball = view.ball.pos;
  return view.players
    .filter((p) => p.side === 'offense' && (p.role === 'OL' || p.role === 'QB' || p.role === 'RB' || p.role === 'TE')
      && Math.abs(p.pos.x - ball.x) <= t.boxYds && p.pos.y >= ball.y - t.boxDeepYds)
    .map((p) => p.pos);
}

/**
 * A shot from `cameraInput` (Auto) for the player's camera choice (`cfg.modes`): Wide is the broadcast shot
 * (`broadcastShot`), Tight the same from closer along the camera's line of sight. Auto returns the shot unchanged.
 */
export function withCameraMode(shot: CameraShot, mode: CameraMode, i: FramingInput, cfg: CameraConfig): CameraShot {
  if (mode === 'auto' || shotVariant(cfg, shot.aspect) !== 'behind') return shot;
  return broadcastShot(shot, i, cfg, mode);
}

/**
 * The broadcast shot (`cfg.broadcast`, J 2026-12-11: the TV's all-22 camera), Wide or Tight. The rig stands on the
 * broadcast camera's line of sight to the spot (on the line, or level with the ball once it is `followPastYds` past
 * the line; across, on the ball for Tight and the players' middle for Wide), `distM` away for Wide and `distM` times `tight.distK` for Tight, and looks where the spot sits `losAt` of
 * the way down the screen. The lens holds `acrossYds` of ground across at the spot (times `distK` for Tight: the
 * same lens from closer). Wide also keeps every player (`wide.padYds` either side of him, and where he'll be
 * `wide.leadS` from now: the rig's springs trail a man running for the sideline) and a lesson's kept points and the
 * catch dots, so the lens widens rather than lose one. Held: the ball isn't re-centered (`aimShot`), and the ball-centering loop rests.
 */
export function broadcastShot(shot: CameraShot, i: FramingInput, cfg: CameraConfig, mode: 'wide' | 'tight'): CameraShot {
  heldFrames.add(i);
  const G = broadcastGeometry(cfg, shot.aspect);
  const tight = mode === 'tight';
  const k = tight ? cfg.modes.tight.distK : 1;
  const ball = i.view.ball.pos;
  // Wide: on the line (or level with the ball once it is `wide.followPastYds` past it), across on the middle of the
  // players (it pans less: a throw to one side doesn't swing the frame off the other).
  const wideY = Math.max(i.view.losY, ball.y - cfg.modes.wide.followPastYds);
  const half = G.acrossYds / 2;
  // Every player, and where he'll be `wide.leadS` from now (the rig's springs trail a man running for the sideline).
  const L = cfg.modes.wide.leadS;
  const men: Vec[] = [];
  let minX = Infinity, maxX = -Infinity;
  for (const p of i.view.players) {
    const a = p.pos, b = { x: a.x + p.vel.x * L, y: a.y + p.vel.y * L };
    men.push(a, b);
    minX = Math.min(minX, a.x, b.x);
    maxX = Math.max(maxX, a.x, b.x);
  }
  const midX = men.length ? (minX + maxX) / 2 : ball.x;
  const wideSpot = { x: midX, y: wideY };
  // Tight: Wide's frame shrunk by `distK` round its own spot (on the ball, following it from `tight.followPastYds`),
  // seen from `distK` of the distance: the same angle and the same lens, closer.
  const spotP = tight ? { x: ball.x, y: Math.max(i.view.losY, ball.y - cfg.modes.tight.followPastYds) } : wideSpot;
  const W = (p: Vec, h: number) => toWorld(p, h, i.offense, i.size, i.yardM);
  const at = (p: Vec, h: number) => W({ x: spotP.x + (p.x - wideSpot.x) * k, y: spotP.y + (p.y - wideSpot.y) * k }, h);
  // The strip across at the line, then every man (`wide.padYds` either side of him), a lesson's kept points, the catch dots.
  const keep = [at({ x: ball.x - half, y: wideY }, 0), at({ x: ball.x + half, y: wideY }, 0)];
  const pad = cfg.modes.wide.padYds;
  for (const m of men) {
    if (pad > 0) keep.push(at({ x: m.x - pad, y: m.y }, 1), at({ x: m.x + pad, y: m.y }, 1));
    keep.push(at(m, 1));
  }
  // Tight keeps what you play with where it really is (not shrunk round the ball): before the snap your whole offense
  // (both widest receivers included) and the box defenders (`tight.boxYds` of the ball across, `boxDeepYds` past the
  // line), and all play a lesson's points and the catch dots. The lens widens from the closer camera to hold them.
  // Per orientation (`tight.keepOffense`): upright the splits span the field's width, so holding them makes Tight Wide.
  const real = (p: Vec) => W(p, 1);
  const keepOff = cfg.modes.tight.keepOffense[shot.aspect >= cfg.modes.landscapeAspect ? 'landscape' : 'portrait'];
  if (tight && keepOff) {
    if (i.view.phase === 'presnap') {
      for (const p of i.view.players) {
        const box = Math.abs(p.pos.x - ball.x) <= cfg.modes.tight.boxYds && p.pos.y - i.view.losY <= cfg.modes.tight.boxDeepYds;
        if (p.side !== 'offense' && !box) continue;
        keep.push(real(p.pos));
        if (pad > 0) keep.push(real({ x: p.pos.x - pad, y: p.pos.y }), real({ x: p.pos.x + pad, y: p.pos.y }));
      }
    }
    for (const p of i.keep ?? []) keep.push(real(p));
    for (const p of i.catchPoints ?? []) keep.push(real(p));
  } else {
    for (const p of i.keep ?? []) keep.push(at(p, 1));
    for (const p of i.catchPoints ?? []) keep.push(at(p, 1));
  }
  const spot = W(spotP, 0);
  const behind = placeFor(i, cfg, shot.aspect, k, spotP);
  const base = rigConfig(BROADCAST as Record<string, Record<string, number>>, cfg.rig);
  // The lens is the kept points' (a hair of strip of the rig's own, at no margin): the strip across is the lens.
  const F = cfg.modes.fit, frameTight = F.frameTightM, margin = F.margin;
  const rigCfg = { ...base, behind: { ...base['behind'], ...behind, ahead: 0 }, frame: { ...base['frame'], tight: frameTight, margin } };
  const focus = { x: spot.x, z: spot.z };
  // Look further ahead and the spot slides down the screen: search for the look that puts it `losAt` down. The rig is
  // worked out at rest (`restShot`, as its first frame) rather than built for every try.
  const pts = pointSet(keep);
  const look = (ahead: number) => {
    rigCfg.behind['ahead'] = ahead;
    return restShot(rigCfg, focus, pts, shot.dir, shot.aspect);
  };
  const lo0 = F.aheadLoK * behind.back, hi0 = F.aheadHiK * behind.back + F.aheadHiM;
  const g = (a: number) => (screenHeights(look(a), [spot])[0] ?? 1) - G.losAt;
  // A first guess in closed form (`aheadFor`: the look that puts the spot `losAt` down for the lens at the last
  // guess), then false position from a bracket `fit.bracketM` either side of it (the whole range if that misses).
  let a0 = 0;
  for (let k = 0; k < F.guesses; k++) {
    const next = aheadFor(look(a0), spot, G.losAt, shot.dir, focus.z);
    a0 = Number.isFinite(next) ? Math.max(lo0, Math.min(hi0, next)) : hi0;
  }
  const near = [Math.max(lo0, a0 - F.bracketM), Math.min(hi0, a0 + F.bracketM)] as const;
  const gl = g(near[0]), gh = g(near[1]);
  let ahead = gl < 0 && gh > 0 ? rootAt(near[0], near[1], g, F.toleranceY, F.maxIterations, gl, gh) : rootAt(lo0, hi0, g, F.toleranceY, F.maxIterations);
  // ...but never so far that the frame's top edge passes over the far stands into the dark (the lens wide for a deep
  // route, or the camera close on a short field): then look nearer, the line a little higher up the screen.
  const over = (a: number) => topOverStandsM(look(a), shot.dir, i, cfg);
  if (over(ahead) > 0) ahead = rootAt(lo0, ahead, over, F.toleranceM, F.maxIterations);
  return { focus, keep, zoom: 1, dir: shot.dir, aspect: shot.aspect, ahead, behind, frameTight, margin, held: true };
}

/**
 * Whether a camera's frame tops out on the field or the stands: its top edge (straight ahead) passes the back of the
 * stands behind the far end line at least `topMarginM` under their top (`cfg.stands`' last tier), or meets the ground first.
 */
export function topOnStands(c: { pos: P3; look: P3; fov: number }, dir: number, i: Pick<FramingInput, 'size' | 'yardM'>, cfg: CameraConfig): boolean {
  return topOverStandsM(c, dir, i, cfg) <= 0;
}

/** How far (metres) the frame's top edge passes over the limit `topOnStands` holds it to (at most 0: within it). */
export function topOverStandsM(c: { pos: P3; look: P3; fov: number }, dir: number, i: Pick<FramingInput, 'size' | 'yardM'>, cfg: CameraConfig): number {
  const last = cfg.stands.tiers[cfg.stands.tiers.length - 1]!;
  const backZ = dir * ((i.size.totalYds / 2) * i.yardM + cfg.stands.fromEndLineM + last.backM);
  const down = Math.atan2(c.pos.y - c.look.y, Math.hypot(c.look.x - c.pos.x, c.look.z - c.pos.z)) - (c.fov * Math.PI) / 360;
  return c.pos.y - Math.tan(down) * Math.abs(backZ - c.pos.z) - (last.topM - cfg.stands.topMarginM);
}

/**
 * Where `g` (rising with its argument) crosses 0 between `lo` and `hi`, by false position (the Illinois kind): within
 * `tol` of 0, or after `maxIter` tries (then the bracket's low side, where `g` is under 0). An end where `g` is already
 * past 0 is the answer (`lo` if `g(lo)` >= 0, `hi` if `g(hi)` <= 0). `gLo` and `gHi`: `g` at the ends, when known.
 */
export function rootAt(lo: number, hi: number, g: (x: number) => number, tol: number, maxIter: number, gLo = g(lo), gHi?: number): number {
  let gl = gLo;
  if (gl >= 0) return lo;
  let gh = gHi ?? g(hi);
  if (gh <= 0) return hi;
  let side = 0;
  for (let k = 0; k < maxIter; k++) {
    const m = (lo * gh - hi * gl) / (gh - gl);
    const gm = g(m);
    if (Math.abs(gm) <= tol) return m;
    if (gm < 0) {
      lo = m; gl = gm;
      if (side === -1) gh /= 2;
      side = -1;
    } else {
      hi = m; gh = gm;
      if (side === 1) gl /= 2;
      side = 1;
    }
  }
  return lo;
}

/**
 * The look-ahead (metres past the focus at `focusZ`, the way the play goes) that would put `spot` `losAt` of the way
 * down the screen, keeping `c`'s camera and lens: the spot's angle under level, less the angle `losAt` sits under the
 * frame's middle, is the look's pitch, and the look meets the rig's ground that far out (Infinity: it never does).
 */
export function aheadFor(c: { pos: P3; look: P3; fov: number }, spot: P3, losAt: number, dir: number, focusZ: number): number {
  const t = Math.tan((c.fov * Math.PI) / 360), d = dir >= 0 ? 1 : -1;
  const below = Math.atan2(c.pos.y - spot.y, Math.hypot(spot.x - c.pos.x, spot.z - c.pos.z));
  const pitch = below - Math.atan((losAt - 0.5) * 2 * t);
  if (!(pitch > 0)) return Infinity;
  const D = (c.pos.y - c.look.y) / Math.tan(pitch), dx = c.look.x - c.pos.x;
  const along = Math.sqrt(Math.max(0, D * D - dx * dx));
  return d * (c.pos.z - focusZ) + along;
}

/**
 * The rig's camera at rest for a held shot (3d_engine's broadcast rig, the 'behind' variant at zoom 1: what its first
 * `update` gives, without building a rig): behind and above `focus` by `behind.back` and `behind.height` (across,
 * `behind.follow_x` of it), looking `behind.ahead` past it at the rig's ground; dollied back if its widest lens can't
 * hold the kept points; the lens fitted to them and the strip `frame.tight` across. A test holds it to the rig.
 */
export function restShot(rc: Record<string, Record<string, number>>, focus: { x: number; z: number }, keep: PointSet | readonly { x: number; y?: number; z: number }[], dir: number, aspect: number): { pos: P3; look: P3; fov: number } {
  const P = 'xs' in keep ? keep : pointSet(keep);
  const B = rc['behind']!, Fr = rc['frame']!, Fv = rc['fov']!, d = dir >= 0 ? 1 : -1;
  const look = { x: focus.x, y: Fr['ground']!, z: focus.z + d * B['ahead']! };
  let pos = { x: focus.x * B['follow_x']!, y: B['height']!, z: focus.z - d * B['back']! };
  const e = Fr['tight']! / 2, margin = Fr['margin']!;
  const tMax = Math.tan((Fv['max']! * Math.PI) / 360) / margin;
  let t = tanFit(pos, look, e, P, aspect);
  for (let k = 0; k < 3; k++) {
    const need = t / tMax;
    if (need <= 1.001) break;
    pos = { x: look.x + (pos.x - look.x) * need, y: look.y + (pos.y - look.y) * need, z: look.z + (pos.z - look.z) * need };
    t = tanFit(pos, look, e, P, aspect);
  }
  const fov = (2 * Math.atan(t * margin) * 180) / Math.PI;
  return { pos, look, fov: Math.max(Fv['min']!, Math.min(Fv['max']!, fov || Fv['min']!)) };
}

/** Kept points as flat arrays (world metres; a point with no height is 1 m up, as the rig takes it), for fitting a lens many times. */
export interface PointSet { xs: Float64Array; ys: Float64Array; zs: Float64Array }
export function pointSet(pts: readonly { x: number; y?: number; z: number }[]): PointSet {
  const n = pts.length, xs = new Float64Array(n), ys = new Float64Array(n), zs = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const p = pts[k]!;
    xs[k] = p.x;
    ys[k] = p.y ?? 1;
    zs[k] = p.z;
  }
  return { xs, ys, zs };
}

/**
 * tan(half the vertical fov) that keeps in view, from `pos` looking at `look`, the strip `e` metres either side of the
 * look point on the ground and every kept point (3d_engine's `tanToFit` over the rig's own list; points within 0.5 m
 * in front of the camera or behind it don't count).
 */
function tanFit(pos: P3, look: P3, e: number, P: PointSet, aspect: number): number {
  let fx = look.x - pos.x, fy = look.y - pos.y, fz = look.z - pos.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  const rl = Math.hypot(fz, fx) || 1, rx = -fz / rl, rz = fx / rl;
  // up = right x forward (right is level)
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  let t = 0;
  const one = (x: number, y: number, z: number) => {
    const dx = x - pos.x, dy = y - pos.y, dz = z - pos.z, zz = dx * fx + dy * fy + dz * fz;
    if (zz <= 0.5) return;
    t = Math.max(t, Math.abs(dx * ux + dy * uy + dz * uz) / zz, Math.abs(dx * rx + dz * rz) / zz / aspect);
  };
  one(look.x + rx * e, 0, look.z + rz * e);
  one(look.x - rx * e, 0, look.z - rz * e);
  const { xs, ys, zs } = P;
  for (let k = 0; k < xs.length; k++) one(xs[k]!, ys[k]!, zs[k]!);
  return t;
}

/** 3d_engine's rig settings with the game's overrides laid over them section by section (a section keeps the keys it isn't given). */
export function rigConfig<T extends Record<string, unknown>>(base: T, over: RigOverrides): T {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = base[k];
    out[k] = b && typeof b === 'object' ? { ...(b as Record<string, unknown>), ...v } : { ...v };
  }
  return out as T;
}
