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
import type { CameraConfig, RigOverrides } from './config';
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

/** The rig's `behind` placement for a shot: closer and lower on a carry, `rig.behind`'s otherwise (`null` = leave the rig's). */
function behindFor(carry: boolean, cfg: CameraConfig): { back: number; height: number } | null {
  if (carry) return { back: cfg.carry.backM, height: cfg.carry.heightM };
  const b = cfg.rig['behind'];
  return b && b['back'] !== undefined && b['height'] !== undefined ? { back: b['back'], height: b['height'] } : null;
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
    // The carry shot: tight on him (and `padYds` either side) and where he's going, the nearest defenders kept. On defense too.
    const carrier = i.view.players.find((p) => p.id === i.view.ball.carrierId)!;
    const f = world(focus, 0);
    const keep = widen([carrier.pos, ...carryThreats(i.view, carrier, cfg)], F.padYds).map((p) => world(p));
    return { focus: { x: f.x, z: f.z }, keep, zoom: cfg.carry.zoom, dir, aspect, ahead: i.defense ? ahead : F.carryAheadM, behind: behindFor(true, cfg), frameTight: F.frameTightM, quick: true };
  }
  const play = framingPlay(i, cfg);
  if (i.defense && kind === 'routes' && i.view.phase === 'live') {
    // Live on defense, before the ball goes anywhere: between the passer and your man, closer than the whole field.
    const you = i.defense.you ? toWorld(i.defense.you, 0, i.offense, i.size, i.yardM) : null;
    const qb = play.qb ?? play.ball;
    const keep = you ? [qb, { x: you.x, y: 1, z: you.z }] : [qb];
    const mid = you ? { x: (qb.x + you.x) / 2, z: (qb.z + you.z) / 2 } : { x: qb.x, z: qb.z };
    return { focus: mid, keep, zoom: cfg.defense.liveZoom, dir, aspect, ahead, behind: behindFor(false, cfg) };
  }
  if (!i.defense && i.view.playType === 'run' && (kind === 'formation' || kind === 'carrier')) {
    // Your run, from the call until the handoff: the box, `padYds` either side, at once.
    const box = boxOf(i.view, cfg);
    if (box.length) {
      const keep = [...widen(box, F.padYds), ...(i.keep ?? [])].map((p) => world(p));
      const mid = world(boxMiddle(box), 0);
      return banded({ focus: { x: mid.x, z: mid.z }, keep, zoom: 1, dir, aspect, ahead: cfg.aheadM.formation, behind: behindFor(false, cfg), frameTight: F.frameTightM, quick: true }, i, cfg);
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
    return banded({ focus: mid, keep, zoom: 1, dir, aspect, ahead, behind: behindFor(false, cfg) }, i, cfg);
  }
  const f = playFraming(play, { ...FOOTBALL_CAMERA, lead: cfg.ballLeadS });
  return { ...f, dir, aspect, ahead, behind: behindFor(false, cfg) };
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

/** `fitBand` when the input names a band (on offense), else the shot as it is. */
const banded = (shot: CameraShot, i: FramingInput, cfg: CameraConfig): CameraShot => (i.band && !i.defense ? fitBand(shot, i, cfg, i.band) : shot);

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
 * A wide or box shot fitted into the free part of the screen (portrait, the rig's camera behind the play): centred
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

/** Where your carry shot puts the carrier on the screen (0 = top): `band.carryAt` of the way down the free band, never
 *  lower than `band.carryMaxY` (J, 2026-12-05: the lower middle, the field ahead of him in view, clear of both thumbs). */
export function carryTarget(cfg: CameraConfig, band: ScreenBand): number {
  return Math.min(cfg.band.carryMaxY, band.top + (band.bottom - band.top) * cfg.band.carryAt);
}

/**
 * Your carry shot placed so the carrier stands at `carryTarget` (J: the steering thumb blocked him; then "the ball
 * carrier spends the whole game in the top 1/4 of the screen"): the rig's look-ahead is searched so his screen height
 * lands there with the rig at rest, plus `trimM` (`carryTrimStep`: what the moving rig's springs and dead zone need on
 * top, so he stays there while he runs); the shot's frame and keep are left as they are.
 */
export function fitCarry(shot: CameraShot, i: FramingInput, cfg: CameraConfig, band: ScreenBand, trimM = 0): CameraShot {
  const c = isCarry(i.view) ? i.view.players.find((p) => p.id === i.view.ball.carrierId) : undefined;
  if (!c || i.defense) return shot;
  const carrier = toWorld(c.pos, 1, i.offense, i.size, i.yardM);
  const variant = shotVariant(cfg, shot.aspect);
  // How fast he runs upfield (m/s): the rig trails a running man (springs and a dead zone), so the shot leads him more.
  const before = i.prev?.players.find((p) => p.id === c.id);
  const upfield = Math.max(0, (before ? (c.pos.y - before.pos.y) * (1000 / i.tickMs) : c.vel.y) * i.yardM);
  if (variant === 'sideline') return fitCarrySideline(shot, carrier, cfg, upfield);
  if (variant !== 'behind') return shot;
  const B = cfg.band;
  const target = carryTarget(cfg, band);
  const base = rigConfig(BROADCAST as Record<string, Record<string, number>>, cfg.rig);
  const yAt = (ahead: number): number | null => {
    const rig = createBroadcast({
      variant: 'behind',
      cfg: { ...base, behind: { ...base['behind'], ahead, ...(shot.behind ? { back: shot.behind.back, height: shot.behind.height } : {}) }, frame: { ...base['frame'], ...(shot.frameTight !== undefined ? { tight: shot.frameTight } : {}), ...(shot.margin !== undefined ? { margin: shot.margin } : {}) } },
    });
    return screenHeights(rig.update({ focus: shot.focus, keep: shot.keep, zoom: shot.zoom, dir: shot.dir, aspect: shot.aspect }), [carrier])[0] ?? null;
  };
  // Look further ahead and he slides down the screen.
  let lo = B.minAheadM, hi = B.maxAheadM;
  for (let j = 0; j < B.carrySteps; j++) {
    const a = (lo + hi) / 2, y = yAt(a);
    if (y === null) return shot;
    if (y < target) lo = a;
    else hi = a;
  }
  // Look further ahead the faster he goes upfield (the rig's lag), plus what the closing loop has found.
  return { ...shot, ahead: (lo + hi) / 2 + upfield * B.leadPerMps + trimM };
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

/**
 * The carry fit's closing loop, one frame: the rig is springs and a dead zone, so a running carrier pulls ahead of a
 * shot fitted at rest and climbs the screen. Where he really is (`y`, the frame just drawn) against `carryTarget` moves
 * the extra look-ahead by `band.trimGain` metres per screen height per second, within ±`band.maxTrimM`. Pure.
 */
export function carryTrimStep(trimM: number, y: number, target: number, dtS: number, cfg: CameraConfig): number {
  const B = cfg.band;
  const next = trimM + B.trimGain * (target - y) * dtS;
  return Math.max(-B.maxTrimM, Math.min(B.maxTrimM, next));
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
 * A shot from `cameraInput` (Auto) for the player's camera choice (`cfg.modes`). Tight: the box filling the screen
 * before the snap, the carrier and his nearest defenders on a carry, from low and close (never nearer the play than
 * `minClearM`); other shots zoomed up. Wide: zoom held at the pass shot's, every player kept, the rig's own placement.
 * Auto returns the shot unchanged.
 */
export function withCameraMode(shot: CameraShot, mode: CameraMode, i: FramingInput, cfg: CameraConfig): CameraShot {
  if (mode === 'auto') return shot;
  const world = (p: Vec, h = 1) => {
    const q = toWorld(p, h, i.offense, i.size, i.yardM);
    return { x: q.x, y: q.y, z: q.z };
  };
  if (mode === 'wide') {
    const keep = [...shot.keep, ...i.view.players.map((p) => world(p.pos))];
    const { frameTight: _t, quick: _q, ...rest } = shot;
    return { ...rest, zoom: Math.min(shot.zoom, cfg.modes.wide.zoom), keep, behind: behindFor(false, cfg) };
  }
  const t = cfg.modes.tight;
  const place = (s: { backM: number; heightM: number }) => ({ back: Math.max(t.minClearM, s.backM), height: Math.max(t.minClearM / 2, s.heightM) });
  const pts = i.view.phase === 'presnap' ? boxOf(i.view, cfg) : [];
  if (pts.length) {
    // The box, `padYds` wider either side, with the look on its middle.
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min(...xs) - t.padYds, maxX = Math.max(...xs) + t.padYds, minY = Math.min(...ys), maxY = Math.max(...ys);
    const keep = [{ x: minX, y: minY }, { x: maxX, y: minY }, { x: minX, y: maxY }, { x: maxX, y: maxY }, ...pts].map((p) => world(p));
    const mid = world({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, 0);
    return { ...shot, focus: { x: mid.x, z: mid.z }, keep, zoom: 1, ahead: t.presnap.aheadM, behind: place(t.presnap), frameTight: t.frameTightM };
  }
  const carrier = isCarry(i.view) ? i.view.players.find((p) => p.id === i.view.ball.carrierId) : undefined;
  if (carrier) {
    // The carrier and his nearest defenders, from low behind him.
    const threats = carryThreats(i.view, carrier, { ...cfg, carry: { ...cfg.carry, threats: t.carry.threats } });
    const keep = [world(carrier.pos), ...threats.map((p) => world(p))];
    return { ...shot, keep, zoom: 1, ahead: t.carry.aheadM, behind: place(t.carry), frameTight: t.frameTightM };
  }
  return { ...shot, zoom: Math.min(1, shot.zoom + t.zoomUp) };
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
