/**
 * What a pass block rep pays (docs/decisions/learned_matchups.md). The job: the blocker kept him off the passer until the
 * time was up, or the rusher reached him. EPA: a sack is what the lost yards and the down are worth; a throw that gets
 * away is worth what throws with a rusher that near were worth.
 */
import type { PlayState } from '../../../../engine/src';
import { epaOf } from '../situation';
import { holdIds, type HoldGoal, type HoldSide } from './lineup';

/**
 * EPA of a pass by how far the nearest rusher is (center to center, yards) when it leaves. Measured 2027-01-02: 24,000
 * full 11 on 11 snaps of seven pass plays, today's AI on both sides, 1st & 10, 2nd & 6, 3rd & 4 and 3rd & 10; each point
 * is the average of 279 to 5,856 throws. Who was near when is not controlled for: a better line also gives more time.
 */
export const THROW_EPA: readonly (readonly [yards: number, epa: number])[] = [[1.1, -0.38], [1.9, -0.14], [2.6, -0.04], [3.4, 0.12], [4.1, 0.25], [4.9, 0.6]];
export function throwEpa(yards: number): number {
  const T = THROW_EPA, n = T.length - 1;
  if (yards <= T[0]![0]) return T[0]![1];
  for (let i = 1; i <= n; i++) if (yards <= T[i]![0]) { const [a, x] = T[i - 1]!, [b, y] = T[i]!; return x + ((yards - a) / (b - a)) * (y - x); }
  return T[n]![1];
}

export interface HoldEnd { /** He got his hands on the passer (a sack, or a grab the passer shook off). */ reached: boolean; /** When, seconds from the snap; the whole time if he never did. */ atS: number; epa: number; /** How near he was at the end, yards. */ nearYds: number }

/** Reached so far: the passer is down, or in his grasp now. */
export const inReach = (s: PlayState): boolean => !!s.grasp || s.result?.reason === 'sack';
const secondsIn = (s: PlayState): number => (s.snapTimeMs === null ? 0 : (s.timeMs - s.snapTimeMs) / 1000);

/** How the rep stands now. `reachedAt`: when he first had him (s), if he has (the driver keeps it). */
export function holdEnd(s: PlayState, { sit }: HoldGoal, reachedAt: number | null): HoldEnd {
  const ids = holdIds(s), p = s.disks.find((d) => d.id === ids.passer)!, r = s.disks.find((d) => d.id === ids.rusher)!;
  const nearYds = Math.sqrt((p.pos.x - r.pos.x) ** 2 + (p.pos.y - r.pos.y) ** 2);
  const lost = s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId);
  const sacked = s.result?.reason === 'sack';
  return { reached: reachedAt !== null || inReach(s), atS: reachedAt ?? secondsIn(s), epa: sacked ? epaOf(sit, s.result!.yards, lost) : throwEpa(nearYds), nearYds };
}

/** The job's pay, 1 for doing it: reaching him counts the moment it happens, holding him off only once the time is up. */
export const jobPay = (s: PlayState, side: HoldSide, reachedAt: number | null): number => {
  const reached = reachedAt !== null || inReach(s);
  return side === 'rusher' ? (reached ? 1 : 0) : s.phase === 'resolved' && !reached ? 1 : 0;
};
/** The rep's EPA as this man is paid it: the offense's for the blocker, its opposite for the rusher; nothing until it is over. */
export const epaPay = (s: PlayState, side: HoldSide, goal: HoldGoal, reachedAt: number | null): number => (s.phase === 'resolved' ? holdEnd(s, goal, reachedAt).epa * (side === 'blocker' ? 1 : -1) : 0);
