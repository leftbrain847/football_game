/**
 * The alley (`next.rf.alley`, lane RF2). On a sweep the corner turns the ball in and the linebackers chase it out; the
 * lane between them is the safety's. He sees the linemen pull his way, comes down sooner than on a run inside, and
 * takes the ball's inside hip. He is out of the middle by then: a run that comes back across him has the good look.
 */
import type { ResolvedConfig } from '../../config/game';
import { clamp, distance, type Vec } from '../../math/vec';
import { depthScale } from '../defenseRoles';
import { ratingDelta } from '../ratings';
import { diskOf, type LineState, type PlayState, type Stone } from '../state';
import { pursuitPoint } from '../pursuit';
import type { SteerCommand } from '../steering';

/** In force on this play: switched on, and against the carriers it is for. */
const inForce = (config: ResolvedConfig): boolean => config.next.rf.alley.enabled && (!config.next.rf.alley.personOnly || config.yac.carrier.control === 'player');

/** The side the run is going outside to, as he sees it (`key`): −1, 1, or 0 for one straight ahead (`outsideYds` is small: a ball already on his side counts too, so inside runs bring him as well). */
export function outsideRun(state: PlayState, line: LineState, key: { pos: Vec; vel: Vec }, config: ResolvedConfig): -1 | 0 | 1 {
  const A = config.next.rf.alley;
  const from = (x: number): number => x - state.spotX;
  const side = (x: number): -1 | 1 => (x < 0 ? -1 : 1);
  const now = from(key.pos.x), soon = from(key.pos.x + key.vel.x * A.seeS);
  if (Math.abs(now) >= A.outsideYds) return side(now);
  if (Math.abs(soon) >= A.outsideYds && Math.abs(key.vel.x) >= A.acrossYps) return side(soon);
  const pullers = (line.pullers ?? []).flatMap((id) => diskOf(state.disks, id) ?? []);
  if (pullers.length < A.pullers) return 0;
  const across = pullers.reduce((s, p) => s + p.vel.x, 0) / pullers.length;
  // Enough of them going the ball's way is a sweep; against it is a counter, and he waits for the ball (a sharp safety, whose key follows the pullers, goes with them).
  return Math.abs(across) >= A.acrossYps && across * key.vel.x > 0 ? side(across) : 0;
}

/** When he comes down on a run outside, instead of `readAt` (his read of any run). */
export function alleyReadAt(startMs: number, readAt: number, d: Stone, config: ResolvedConfig): number {
  const A = config.next.rf.alley;
  return startMs + (readAt - startMs) * clamp(A.readFactor * (1 - A.perAwareness * ratingDelta(d, 'awareness', config.ratings)), 0, 1);
}

/** When the corner on the side of a run outside comes up to turn it in: as soon as the safety would with `corners`, else his read of any run. */
export function cornerReadAt(state: PlayState, d: Stone, key: { pos: Vec; vel: Vec }, side: -1 | 1, config: ResolvedConfig): number {
  const line = state.line, rf = line?.rf;
  if (!line || !rf) return 0;
  const readAt = rf.readAt[d.id] ?? 0;
  return config.next.rf.alley.corners && inForce(config) && outsideRun(state, line, key, config) === side ? alleyReadAt(rf.startMs, readAt, d, config) : readAt;
}

/**
 * The finish, once the ball is outside: a linebacker, safety or corner in front of a carrier past the line and within `closeYds` plays the ball he sees, not where
 * it was a reaction ago, and runs through it. The last safety never does (he is ordered before this). `null` = a run inside, not that near, beaten, or he hasn't read run.
 */
export function finishCommand(state: PlayState, d: Stone, speed: number, config: ResolvedConfig): SteerCommand | null {
  const rf = state.line?.rf, A = config.next.rf.alley;
  if (!rf || !inForce(config) || state.yac?.kind !== 'run' || state.timeMs < (rf.readAt[d.id] ?? Number.POSITIVE_INFINITY)) return null;
  const ball = diskOf(state.disks, state.yac.carrierId);
  if (!ball || ball.pos.y < state.losY || Math.abs(ball.pos.x - state.spotX) < A.finishOutsideYds || d.pos.y <= ball.pos.y || distance(d.pos, ball.pos) > A.closeYds) return null;
  return { type: 'seek', point: pursuitPoint(d.pos, ball.pos, ball.vel, speed, config, true), speed, arrive: false };
}

/** The safety's order in the alley, or `null`: not an outside run to his side, not read yet, or already beaten. */
export function alleyCommand(state: PlayState, d: Stone, key: { pos: Vec; vel: Vec }, speed: number, config: ResolvedConfig): SteerCommand | null {
  const line = state.line, rf = line?.rf, A = config.next.rf.alley;
  if (!line || !rf || !inForce(config) || !rf.safeties.includes(d.id)) return null;
  const side = outsideRun(state, line, key, config);
  if (side === 0 || (d.home.x - state.spotX) * side <= 0 || d.pos.y <= key.pos.y) return null;
  if (state.timeMs < alleyReadAt(rf.startMs, rf.readAt[d.id]!, d, config)) return null;
  const meet = pursuitPoint(d.pos, key.pos, key.vel, speed, config, state.yac !== null);
  const x = A.hip ? side * Math.min(side * meet.x, side * key.pos.x) : meet.x;
  return { type: 'seek', point: { x: x - side * A.insideYds, y: Math.max(state.losY + A.fillYds * depthScale(state.losY, config), meet.y) }, speed, arrive: false };
}
