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
import type { SteerCommand } from '../steering';

/** The side the run is going outside to, as he sees it (`key`): −1, 1, or 0 for a run inside. */
export function outsideRun(state: PlayState, line: LineState, key: { pos: Vec; vel: Vec }, config: ResolvedConfig): -1 | 0 | 1 {
  const A = config.next.rf.alley;
  const from = (x: number): number => x - state.spotX;
  const side = (x: number): -1 | 1 => (x < 0 ? -1 : 1);
  const now = from(key.pos.x), soon = from(key.pos.x + key.vel.x * A.seeS);
  if (Math.abs(now) >= A.outsideYds) return side(now);
  if (Math.abs(soon) >= A.outsideYds && Math.abs(key.vel.x) >= A.acrossYps) return side(soon);
  const pullers = (line.pullers ?? []).flatMap((id) => diskOf(state.disks, id) ?? []);
  if (pullers.length < 2) return 0;
  const across = pullers.reduce((s, p) => s + p.vel.x, 0) / pullers.length;
  // Two of them going the ball's way is a sweep; against it is a counter, and he waits for the ball.
  return Math.abs(across) >= A.acrossYps && across * key.vel.x > 0 ? side(across) : 0;
}

/** When he comes down on a run outside, instead of `readAt` (his read of any run). */
export function alleyReadAt(startMs: number, readAt: number, d: Stone, config: ResolvedConfig): number {
  const A = config.next.rf.alley;
  return startMs + (readAt - startMs) * clamp(A.readFactor * (1 - A.perAwareness * ratingDelta(d, 'awareness', config.ratings)), 0, 1);
}

/** Where they meet, each running at the other, and when (s). */
function meeting(d: Stone, key: { pos: Vec; vel: Vec }, speed: number): Vec {
  const s = distance(d.pos, key.pos) / Math.max(1, speed + Math.max(0, key.vel.y));
  return { x: key.pos.x + key.vel.x * s, y: key.pos.y + key.vel.y * s };
}

/**
 * The finish: a linebacker, safety or corner in front of the carrier and within `closeYds` plays the ball he sees, not where
 * it was a reaction ago, and runs through it. `null` = not that near, beaten, or he hasn't read run.
 */
export function finishCommand(state: PlayState, d: Stone, speed: number, config: ResolvedConfig): SteerCommand | null {
  const rf = state.line?.rf, A = config.next.rf.alley;
  if (!rf || !A.enabled || state.yac?.kind !== 'run' || state.timeMs < (rf.readAt[d.id] ?? Number.POSITIVE_INFINITY)) return null;
  const ball = diskOf(state.disks, state.yac.carrierId);
  if (!ball || ball.pos.y < state.losY || d.pos.y <= ball.pos.y || distance(d.pos, ball.pos) > A.closeYds) return null;
  return { type: 'seek', point: meeting(d, ball, speed), speed, arrive: false };
}

/** The safety's order in the alley, or `null`: not an outside run to his side, not read yet, or already beaten. */
export function alleyCommand(state: PlayState, d: Stone, key: { pos: Vec; vel: Vec }, speed: number, config: ResolvedConfig): SteerCommand | null {
  const line = state.line, rf = line?.rf, A = config.next.rf.alley;
  if (!line || !rf || !A.enabled || !rf.safeties.includes(d.id)) return null;
  const side = outsideRun(state, line, key, config);
  if (side === 0 || (d.home.x - state.spotX) * side <= 0 || d.pos.y <= key.pos.y) return null;
  if (state.timeMs < alleyReadAt(rf.startMs, rf.readAt[d.id]!, d, config)) return null;
  const meet = meeting(d, key, speed);
  return { type: 'seek', point: { x: meet.x - side * A.insideYds, y: Math.max(state.losY + A.fillYds * depthScale(state.losY, config), meet.y) }, speed, arrive: false };
}
