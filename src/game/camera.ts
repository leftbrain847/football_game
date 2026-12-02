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

/** Which shot a moment calls for (the same rule playFraming applies; named for tests and the HUD). */
export function shotKind(view: Pick<RenderView, 'phase' | 'playType' | 'ball' | 'players'>): ShotKind {
  if (view.phase === 'resolved') return 'dead';
  if (view.ball.status === 'inFlight') return 'ball';
  const carrier = view.players.find((p) => p.id === view.ball.carrierId);
  const qbHasIt = !carrier || carrier.role === 'QB';
  if (view.playType === 'pass' && qbHasIt) return 'routes';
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
}

/** The play as 3d_engine's football framing rule reads it: world metres, x and z. */
export function framingPlay(i: FramingInput, cfg: CameraConfig): PlayForFraming {
  const { view } = i;
  const w = (p: Vec, h = 0) => {
    const q = toWorld(p, h, i.offense, i.size, i.yardM);
    return { x: q.x, y: q.y, z: q.z };
  };
  const kind = shotKind(view);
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
  return {
    phase: kind === 'dead' ? 'dead' : kind === 'formation' ? 'presnap' : 'live',
    kind: view.playType,
    thrown: kind === 'ball' || (view.playType === 'pass' && kind === 'carrier'),
    caught: view.playType === 'pass' && (kind === 'carrier' || (kind === 'dead' && !!carrier)),
    ball: { ...ball, vx: before ? (ball.x - before.x) * perS : 0, vz: before ? (ball.z - before.z) * perS : 0 },
    carrier: carrier ? w(carrier.pos, 1) : null,
    qb: qb ? w(qb.pos, 1) : null,
    receivers: receivers.map((p) => w(p.pos, 1)),
    route_ends: [...i.routePoints.map((p) => w(p)), ...pads],
    target: i.ballTarget ? w(i.ballTarget) : null,
    players: view.players.map((p) => w(p.pos, 1)),
  };
}

/** Everything the rig's `update` needs this frame: the rule's focus, points to keep and zoom, plus the way the play goes. */
export function cameraInput(i: FramingInput, cfg: CameraConfig, aspect: number): { focus: { x: number; z: number }; keep: { x: number; y?: number; z: number }[]; zoom: number; dir: 1 | -1; aspect: number; ahead: number } {
  const f = playFraming(framingPlay(i, cfg), { ...FOOTBALL_CAMERA, lead: cfg.ballLeadS });
  return { ...f, dir: attackSign(i.offense), aspect, ahead: cfg.aheadM[shotKind(i.view)] };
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
