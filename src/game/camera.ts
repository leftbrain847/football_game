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
      const keep = widen(box, F.padYds).map((p) => world(p));
      const mid = world(boxMiddle(box), 0);
      return { focus: { x: mid.x, z: mid.z }, keep, zoom: 1, dir, aspect, ahead: cfg.aheadM.formation, behind: behindFor(false, cfg), frameTight: F.frameTightM, quick: true };
    }
  }
  if (kind === 'formation' || kind === 'routes') {
    // The 22 and their routes (none on defense: that would give the call away) and the pads, `marginYds` round them.
    const pts = [...i.view.players.map((p) => p.pos), ...(i.defense ? [] : i.routePoints)];
    const keep = [...i.view.players.map((p) => world(p.pos)), ...(play.route_ends ?? []), ...boxCorners(pts, F.marginYds).map((p) => world(p, 0))];
    const xs = keep.map((p) => p.x), zs = keep.map((p) => p.z);
    const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
    return { focus: mid, keep, zoom: 1, dir, aspect, ahead, behind: behindFor(false, cfg) };
  }
  const f = playFraming(play, { ...FOOTBALL_CAMERA, lead: cfg.ballLeadS });
  return { ...f, dir, aspect, ahead, behind: behindFor(false, cfg) };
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
