import type { ResolvedConfig } from '../config/game';
import * as det from '../math/det';
import type { Vec } from '../math/vec';
import { diskParams } from './diskParams';
import { scrambleNow } from './qbTick';
import { legsSpeedShare } from './next/mq_legs';
import { holder, type PlayState, type Stone } from './state';
import type { SteerCommand } from './steering';

/**
 * Pocket movement for a person's QB (J, 2026-12-06: "QB needs a circle/dial as well"): the `qbMove` input sets his
 * steering while he holds the ball on a pass (`qb.pocket`). He moves (step up, slide, drift, roll out) and can still
 * throw; once he crosses the line he tucks it and is a runner. The engine's own QB never sends it, so every engine-run
 * play is exactly as before.
 */

/** The `qbMove` input: kept on `qb.move` (length held to 1) while he holds the ball on a pass, not mid-throw. */
export function setQbMove(state: PlayState, x: number, y: number, config: ResolvedConfig): PlayState {
  if (!config.qb.pocket.enabled || state.call.type !== 'pass' || state.yac || state.qb.windup || !holder(state)) return state;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return state;
  const len = det.hypot(x, y);
  const move = len > 1 ? { x: x / len, y: y / len } : { x, y };
  return { ...state, qb: { ...state.qb, move } };
}

/** He's moving in the pocket under a person's hand: `qb.move` is set and he still holds the ball on a pass. */
export function pocketQb(state: PlayState): Stone | null {
  return state.qb.move && !state.yac ? holder(state) : null;
}

/** His top pocket speed where he stands: `speedShare` inside the box (`boxYds` of the ball's spot across), `rolloutSpeedShare` outside it. */
export function pocketSpeed(state: PlayState, qb: Stone, config: ResolvedConfig): number {
  const P = config.qb.pocket;
  const out = Math.abs(qb.pos.x - state.spotX) > P.boxYds;
  const legs = config.next.mq.enabled ? legsSpeedShare(state, config) : null;
  return diskParams(config, qb).maxSpeed * Math.max(legs ?? 0, out ? P.rolloutSpeedShare : P.speedShare);
}

/** The steering for the moving QB this tick: seek `aheadYds` along the stick at its share of his pocket speed; 0,0 stops him. */
export function pocketCommand(state: PlayState, config: ResolvedConfig): { id: string; cmd: SteerCommand } | null {
  const qb = pocketQb(state);
  const m = state.qb.move;
  if (!qb || !m) return null;
  const share = det.hypot(m.x, m.y);
  if (share < config.sim.restSpeedEpsilon) return { id: qb.id, cmd: { type: 'stop' } };
  const ahead = config.qb.pocket.aheadYds / share;
  const point: Vec = { x: qb.pos.x + m.x * ahead, y: qb.pos.y + m.y * ahead };
  return { id: qb.id, cmd: { type: 'seek', point, speed: pocketSpeed(state, qb, config) * share, arrive: false } };
}

/** Across the line of scrimmage with the ball he's a runner (today's scramble: tuck, moves, no throw). */
export function pocketCross(state: PlayState): PlayState {
  const qb = pocketQb(state);
  return qb && qb.pos.y > state.losY ? scrambleNow(state, qb) : state;
}
