import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { clamp, distance, type Vec } from '../../math/vec';
import { ratingFactor } from '../ratings';
import { holder, type PlayState, type Stone } from '../state';
import { engagementOf } from '../trenches';
import { pumping } from './qb_pump';

/**
 * Accuracy from the body (`next.qb.body`, off by default): what the passer's feet, his run and the men at him do to the
 * miss. The same numbers for a person's throw and the engine's own quarterback, who also counts them when he weighs a
 * throw. No roll of its own: the miss keeps the two rolls it always had, in a wider or tighter disc that leans.
 */

export const PLATFORMS = ['set', 'moving', 'run', 'across', 'backFoot', 'hit'] as const;
/** How he threw it. `set`: feet under him. `moving`: neither set nor off balance enough to name. */
export type Platform = (typeof PLATFORMS)[number];

export interface ThrowBody {
  platform: Platform;
  /** The miss radius is multiplied by this. */
  factor: number;
  /** Where the middle of the miss sits off the aim, as a share of the miss radius (field axes). */
  lean: Vec;
}

const speedOf = (d: Pick<Stone, 'vel'>): number => det.hypot(d.vel.x, d.vel.y);

/** Keeps when his feet last got set (`qb.setSinceMs`), once a tick while he holds the ball. */
export function feetTick(state: PlayState, qb: Stone, config: ResolvedConfig): PlayState {
  if (!config.next.qb.enabled) return state;
  const since = speedOf(qb) < config.next.qb.body.setSpeedYdsPerS ? state.qb.setSinceMs ?? state.timeMs : null;
  return since === (state.qb.setSinceMs ?? null) ? state : { ...state, qb: { ...state.qb, setSinceMs: since } };
}

/** How set his feet are now, 0 to 1. */
export function qbFooting(state: PlayState, qb: Stone, config: ResolvedConfig): number {
  const B = config.next.qb.body;
  const since = state.qb.setSinceMs ?? null;
  return since === null || speedOf(qb) >= B.setSpeedYdsPerS ? 0 : clamp((state.timeMs - since) / Math.max(1, B.setMs), 0, 1);
}

/** How much of a hit he takes as it leaves his hand `releaseMs` from now, 0 to 1. */
export function qbHitShare(state: PlayState, qb: Stone, releaseMs: number, config: ResolvedConfig): number {
  const line = state.line;
  if (!line || line.mode !== 'pass') return 0;
  const H = config.next.qb.body.hit;
  const s = releaseMs / 1000;
  let most = 0;
  for (const id of line.rushers) {
    const r = state.disks.find((d) => d.id === id);
    if (!r) continue;
    // Still in a block, or just missed the sack and in his face: part of a hit.
    const part = !!engagementOf(line, r.id) || (r.stunUntilMs !== null && r.stunUntilMs > state.timeMs);
    // The nearest he gets on the way (a man running past him is not further away for it).
    const rx = r.pos.x - qb.pos.x, ry = r.pos.y - qb.pos.y;
    const vx = r.vel.x - qb.vel.x, vy = r.vel.y - qb.vel.y;
    const v2 = vx * vx + vy * vy;
    const t = v2 > 0 ? clamp(-(rx * vx + ry * vy) / v2, 0, s) : 0;
    const near = det.hypot(rx + vx * t, ry + vy * t);
    const share = clamp((H.farYds - near) / Math.max(1e-6, H.farYds - H.nearYds), 0, 1) * (part ? H.engagedShare : 1);
    if (share > most) most = share;
  }
  return most;
}

/** What his body does to a throw at `aim` that leaves his hand `releaseMs` from now. */
export function throwBody(state: PlayState, qb: Stone, aim: Vec, releaseMs: number, config: ResolvedConfig): ThrowBody {
  const B = config.next.qb.body;
  const d = distance(qb.pos, aim);
  const u = d > 0 ? { x: (aim.x - qb.pos.x) / d, y: (aim.y - qb.pos.y) / d } : { x: 0, y: 1 };
  const moving = speedOf(qb) >= B.setSpeedYdsPerS;
  const vx = moving ? qb.vel.x : 0, vy = moving ? qb.vel.y : 0;
  const side = Math.abs(vx);
  const against = vx * u.x < 0 ? side * Math.abs(u.x) : 0;
  // Moving back always widens it; only a passer a person is backing up (`qb.move`) throws off his back foot. His own drop, or its last steps, is footwork.
  const back = Math.max(0, -vy) * Math.max(0, u.y);
  const drifting = (state.qb.move?.y ?? 0) < 0;
  const charge = Math.max(0, vy - B.run.stepUpYdsPerS);
  const hit = qbHitShare(state, qb, releaseMs, config);
  const parts: [Platform, number][] = [
    ['run', (side + charge) * B.run.perYdPerS + (vx < 0 ? side * B.run.offHandPerYdPerS : 0)],
    ['across', against * B.across.perYdPerS],
    [drifting ? 'backFoot' : 'moving', back * B.backFoot.perYdPerS],
    ['hit', hit * B.hit.error],
  ];
  // Let go with the arm still going on a fake.
  let added = pumping(state, config) ? config.next.qb.pump.wild : 0;
  let worst: [Platform, number] = ['moving', 0];
  for (const p of parts) {
    added += p[1];
    if (p[1] > worst[1]) worst = p;
  }
  const set = qbFooting(state, qb, config);
  const poise = ratingFactor(qb, 'awareness', B.poise, config.ratings);
  const along = (drifting ? back * B.backFoot.longPerYdPerS : 0) - against * B.across.shortPerYdPerS - hit * B.hit.short;
  let lean = { x: u.x * along + vx * B.run.driftPerYdPerS, y: u.y * along };
  const len = det.hypot(lean.x, lean.y);
  if (len > B.maxLean) lean = { x: (lean.x * B.maxLean) / len, y: (lean.y * B.maxLean) / len };
  return {
    platform: worst[1] >= B.namedFrom ? worst[0] : set >= 1 ? 'set' : 'moving',
    factor: (1 - B.setBonus * set) * (1 + added / poise),
    lean,
  };
}

/** The miss the quarterback expects from his body when he weighs a throw: wider, and off to one side. */
export function expectedBodyError(state: PlayState, aim: Vec, config: ResolvedConfig): number {
  const qb = holder(state);
  if (!qb) return 1;
  const b = throwBody(state, qb, aim, config.qb.releaseMs, config);
  return b.factor * (1 + det.hypot(b.lean.x, b.lean.y) / 2);
}
