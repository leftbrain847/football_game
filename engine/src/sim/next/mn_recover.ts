/** Recovery in man coverage (`next.mn.recover`, config/next/mn_recover.ts). Pure, no rolls. */
import type { ResolvedConfig } from '../../config/game';
import { distance, length } from '../../math/vec';
import { diskParams } from '../diskParams';
import { ratingDelta } from '../ratings';
import { diskOf, type Assignment, type BallState, type PlayState, type Stone } from '../state';

export const recoverOn = (config: ResolvedConfig): boolean => config.next.mn.enabled && config.next.mn.recover.enabled;

/** How far defender `d` is ahead of receiver `r` along the way `r` is running (yards; negative = behind him). */
const ahead = (d: Stone, r: Stone): number => { const v = length(r.vel); return v > 0 ? ((d.pos.x - r.pos.x) * r.vel.x + (d.pos.y - r.pos.y) * r.vel.y) / v : 0; };

/** His speed × this: more than 1 for a man defender making up ground on a receiver running straight on (until the catch). */
export function recoverFactor(state: PlayState, d: Stone, config: ResolvedConfig): number {
  if (d.side !== 'defense' || !recoverOn(config) || state.call.type !== 'pass' || state.yac || state.snapTimeMs === null) return 1;
  const C = config.next.mn.recover, a = state.defense.assignments?.[d.id];
  if (a?.type !== 'man' || state.timeMs - state.snapTimeMs < C.afterMs) return 1;
  const r = diskOf(state.disks, a.targetId);
  if (!r || distance(r.pos, d.pos) < C.lostYds || length(r.vel) < C.runShare * diskParams(config, r).maxSpeed) return 1;
  // A person steers his own man at his own speed, and a ball in the air to someone else ends the chase.
  if (d.id === state.human?.id || (state.ball.status === 'inFlight' && state.ball.targetId !== r.id)) return 1;
  // Only while he is really chasing him: running his way, from behind.
  if (r.vel.x * d.vel.x + r.vel.y * d.vel.y <= 0 || ahead(d, r) > 0) return 1;
  return Math.max(C.min, Math.min(C.max, C.factor + C.perSpeed * (ratingDelta(d, 'speed', config.ratings) - ratingDelta(r, 'speed', config.ratings))));
}

/**
 * Does he stay on his man rather than go to the ball (`rideYds`)? Only for a ball thrown at that man, who is running
 * straight on to it (`rideCos`), and only from behind: a defender level with him, in front of him or nearer the ball
 * than he is goes and plays it.
 */
export function ridesHisMan(d: Stone, a: Assignment, ball: BallState, state: PlayState, config: ResolvedConfig): boolean {
  if (!recoverOn(config) || a.type !== 'man' || ball.status !== 'inFlight' || ball.lateral || ball.targetId !== a.targetId || d.id === state.human?.id) return false;
  const C = config.next.mn.recover, r = diskOf(state.disks, a.targetId);
  if (!r || distance(r.pos, d.pos) > C.rideYds) return false;
  const v = length(r.vel), to = distance(r.pos, ball.to);
  if (v < C.runShare * diskParams(config, r).maxSpeed || to === 0) return false;
  const on = ((ball.to.x - r.pos.x) * r.vel.x + (ball.to.y - r.pos.y) * r.vel.y) / (to * v);
  return on >= C.rideCos && ahead(d, r) < 0 && distance(d.pos, ball.to) > to;
}
