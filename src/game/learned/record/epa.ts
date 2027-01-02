/** What a whole play is worth, in the same EPA the drills pay (`situation.ts`), past the lane's 25 yards too. */
import type { PlayState } from '../../../../engine/src';
import table from '../ep_table.json';
import { LANE_YDS, epaOf, pointsAt, type Situation } from '../situation';

/** A gain: a made line, a touchdown and a turnover on downs each at what they are worth. */
export function gainEpa(sit: Situation, yards: number): number {
  if (yards >= sit.yardsToGoal) return table.touchdown - pointsAt(sit.down, sit.distance, sit.yardsToGoal);
  // Tackled in his own end zone: two points.
  if (sit.yardsToGoal - yards >= 100) return -2 - pointsAt(sit.down, sit.distance, sit.yardsToGoal);
  if (yards <= LANE_YDS) return epaOf(sit, yards);
  const to = sit.yardsToGoal - yards;
  const made = yards >= sit.distance;
  const raw = (made ? pointsAt(1, Math.min(10, to), to) : sit.down >= 4 ? -pointsAt(1, 10, 100 - to) : pointsAt(sit.down + 1, sit.distance - yards, to)) - pointsAt(sit.down, sit.distance, sit.yardsToGoal);
  return Math.max(raw, epaOf(sit, LANE_YDS));
}
/** The ball lost `yards` past the line (in the end zone: they start at their 20). */
export function lostEpa(sit: Situation, yards: number): number {
  const to = sit.yardsToGoal - yards;
  return -pointsAt(1, 10, to <= 0 ? 80 : Math.min(99, Math.max(1, 100 - to))) - pointsAt(sit.down, sit.distance, sit.yardsToGoal);
}

/** How a finished play came out, for the offense. */
export function outcomeOf(s: PlayState, sit: Situation): { yards: number; epa: number; turnover: boolean; how: string } {
  const r = s.result;
  if (!r) throw new Error('The play is not over');
  const picked = r.kind === 'defenderWins', fumbled = r.outcome === 'fumbleLost' || s.events.some((e) => e.type === 'fumble' && s.disks.find((d) => d.id === e.recoveredById)?.side === 'defense');
  if (picked) { const at = s.ball.status === 'dead' ? s.ball.pos.y - s.losY : 0; return { yards: 0, epa: lostEpa(sit, at), turnover: true, how: 'picked off' }; }
  if (fumbled) return { yards: r.yards, epa: lostEpa(sit, r.yards), turnover: true, how: 'fumbled it away' };
  const how = r.reason === 'touchdown' || r.yards >= sit.yardsToGoal ? 'touchdown' : r.reason === 'sack' ? 'sacked' : r.reason === 'throwaway' ? 'thrown away' : r.kind === 'noContest' || r.kind === 'tipped' ? 'incomplete' : r.reason === 'outOfBounds' ? 'out of bounds' : 'tackled';
  return { yards: r.yards, epa: gainEpa(sit, how === 'touchdown' ? sit.yardsToGoal : r.yards), turnover: false, how };
}
