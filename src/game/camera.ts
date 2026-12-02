/**
 * Camera rules (J's): on a run, tight on the ball carrier; on a pass, wide enough for the whole route tree until the
 * ball is thrown, then follow the ball; after the catch, the carrier; after the whistle, settle on the ball.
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
export function shotKind(view: Pick<RenderView, 'phase' | 'playType' | 'ball' | 'players'>, defense = false): ShotKind {
  if (view.phase === 'resolved') return 'dead';
  if (defense && view.phase === 'presnap') return 'formation';
  if (view.ball.status === 'inFlight') return 'ball';
  const carrier = view.players.find((p) => p.id === view.ball.carrierId);
  const qbHasIt = !carrier || carrier.role === 'QB';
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

/** Everything the rig's `update` needs this frame: the rule's focus, points to keep and zoom, plus the way the play goes. */
export function cameraInput(i: FramingInput, cfg: CameraConfig, aspect: number): { focus: { x: number; z: number }; keep: { x: number; y?: number; z: number }[]; zoom: number; dir: 1 | -1; aspect: number; ahead: number } {
  const play = framingPlay(i, cfg);
  let f = playFraming(play, { ...FOOTBALL_CAMERA, lead: cfg.ballLeadS });
  const kind = shotKind(i.view, !!i.defense);
  if (i.defense && kind === 'routes' && i.view.phase === 'live') {
    // Live on defense, before the ball goes anywhere: between the passer and your man, closer than the whole field.
    const you = i.defense.you ? toWorld(i.defense.you, 0, i.offense, i.size, i.yardM) : null;
    const qb = play.qb ?? play.ball;
    const keep = you ? [qb, { x: you.x, y: 1, z: you.z }] : [qb];
    const focus = you ? { x: (qb.x + you.x) / 2, z: (qb.z + you.z) / 2 } : { x: qb.x, z: qb.z };
    f = { focus, keep, zoom: cfg.defense.liveZoom };
  }
  return { ...f, dir: attackSign(i.offense), aspect, ahead: i.defense ? cfg.defense.aheadM[kind] : cfg.aheadM[kind] };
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
