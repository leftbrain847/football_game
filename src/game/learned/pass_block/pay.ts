/**
 * What a pass block rep pays (docs/decisions/learned_matchups.md). The job: the blocker kept him off the passer until the
 * time was up, or the rusher reached him. EPA: a sack is what the lost yards and the down are worth; a throw that gets
 * away is worth what throws with a rusher that near were worth.
 */
import type { PlayState } from '../../../../engine/src';
import type { Men, Side } from '../drill';
import { epaOf, type Situation } from '../situation';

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

/** He has him: the passer is down, or in his arms. */
export const reached = (s: PlayState): boolean => !!s.grasp || s.result?.reason === 'sack';
/** How near this rusher is to the passer, yards. */
export function nearYds(s: PlayState, men: Men): number {
  const p = s.disks.find((d) => d.role === 'QB')!, r = s.disks.find((d) => d.id === men.tackler)!;
  return Math.sqrt((p.pos.x - r.pos.x) ** 2 + (p.pos.y - r.pos.y) ** 2);
}
/** This rusher is the one who has him: in a play, another man's sack is neither his doing nor his blocker's fault. */
const his = (s: PlayState, men: Men): boolean => (s.grasp ? s.grasp.rusherId === men.tackler : s.result?.reason === 'sack' && s.result.tacklerId === men.tackler);
/** The job's pay, 1 for doing it: reaching him counts once he has him, holding him off only once the time is up. */
export const holdJob = (s: PlayState, side: Side, men: Men): number => (side === 'tackler' ? (his(s, men) ? 1 : 0) : s.phase === 'resolved' && !his(s, men) ? 1 : 0);
/** The offense's EPA: nothing until it is over. */
export function holdEpa(s: PlayState, sit: Situation, men: Men): number {
  if (!s.result) return 0;
  return s.result.reason === 'sack' ? epaOf(sit, s.result.yards, s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId)) : throwEpa(nearYds(s, men));
}
