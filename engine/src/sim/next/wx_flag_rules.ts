/**
 * What a flag costs (lane WX, `next.wx.flags`). A play with a flag on it has two outcomes: it stands (declined: exactly
 * what the series code does without flags) or the penalty is walked off and the play never happened. The team that was
 * fouled picks (`flags.answer`; `auto` by the engine's expected points). Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import type { FlagCall, NextFlagsConfig } from '../../config/next/wx_flags';
import { expectedPoints } from '../../policies/epaLookup';
import type { DriveState, SeriesState, Team } from '../../series/series';
import { goalLineY } from '../field';
import type { PlayState, SimEvent } from '../state';
import { flagsOf, type FlagEvent } from './wx_flags';

export { flagsOf } from './wx_flags';

type Apply = (series: SeriesState, play: PlayState, config: ResolvedConfig, events?: readonly SimEvent[]) => SeriesState;
type Fresh = (offense: Team, yardsToGoal: number, config: ResolvedConfig, spotX?: number) => DriveState;

const other = (t: Team): Team => (t === 0 ? 1 : 0);

/** The flag on a play: in its events, or (a caller with only the final state) what the officials remember. */
export function flagOnPlay(play: Pick<PlayState, 'events' | 'flags'>, events: readonly SimEvent[] = play.events): FlagEvent | null {
  return events.find((e): e is FlagEvent => e.type === 'flag') ?? play.flags?.thrown ?? null;
}

/** The series after a flagged play, or null when flags are off or none was thrown. `apply` and `fresh` are the series' own `applyPlay` and `newDrive`. */
export function flaggedSeries(series: SeriesState, play: PlayState, config: ResolvedConfig, events: readonly SimEvent[] | undefined, apply: Apply, fresh: Fresh): SeriesState | null {
  const F = flagsOf(config);
  const flag = F && flagOnPlay(play, events);
  if (!F || !flag) return null;
  const stands = apply(series, play, { ...config, next: { ...config.next, wx: { ...config.next.wx, enabled: false } } }, events);
  const walked = walkOff(series, flag, play.losY, config, F, fresh);
  const fouled = flag.side === 'offense' ? other(series.drive.offense) : series.drive.offense;
  const accepted = F.deadBall.includes(flag.foul) || (F.answer === 'auto' ? worth(walked, series, fouled, config) > worth(stands, series, fouled, config) : F.answer === 'accept');
  const call: FlagCall = { foul: flag.foul, side: flag.side, playerId: flag.playerId, accepted };
  const out = accepted ? walked : stands;
  return { ...out, last: { ...out.last!, flag: call } };
}

/** What an outcome is worth to `team`, in points: the score it changed, and the ball where it is now. */
function worth(after: SeriesState, before: SeriesState, team: Team, config: ResolvedConfig): number {
  const them = other(team), d = after.drive;
  const scored = after.score[team] - before.score[team] - (after.score[them] - before.score[them]);
  return scored + (d.offense === team ? 1 : -1) * expectedPoints(config.qb.epa, d.down, d.distance, d.yardsToGoal);
}

/** The penalty walked off from where the ball was snapped, the play wiped out. */
function walkOff(series: SeriesState, flag: FlagEvent, losY: number, config: ResolvedConfig, F: NextFlagsConfig, fresh: Fresh): SeriesState {
  const d = series.drive, plays = series.plays + 1, len = config.sport.field.lengthYds, goal = goalLineY(config.sport);
  if (flag.side === 'offense') {
    // Held (or blocked in the back) in his own end zone: a safety.
    if (!F.deadBall.includes(flag.foul) && flag.foul !== 'illegalMotion' && (flag.spot?.y ?? losY) <= goal - len) {
      const s = config.sport.series, score: [number, number] = [...series.score];
      score[other(d.offense)] += s.safetyPoints;
      return { score, plays, drive: fresh(other(d.offense), s.kickoffYardsToGoal, config), last: { outcome: 'safety', yards: 0 } };
    }
    const back = Math.min(F.yards[flag.foul], (len - d.yardsToGoal) / 2);
    const ytg = d.yardsToGoal + back;
    return { ...series, plays, drive: { ...d, distance: Math.min(d.distance + back, ytg), yardsToGoal: ytg, plays: d.plays + 1 }, last: { outcome: 'continue', yards: -back } };
  }
  const half = d.yardsToGoal / 2;
  let gain = Math.min(F.yards[flag.foul], half);
  const pass = flag.foul === 'passInterference';
  if (pass) {
    // The spot of the foul, or the yards if that is closer; in the end zone, the goal yard line if the yards reach it.
    const at = Math.max(0, (flag.spot?.y ?? losY) - losY), toGoal = d.yardsToGoal - F.interference.goalYards;
    gain = toGoal <= 0 ? Math.min(at, half) : Math.min(F.yards.passInterference, at, toGoal);
  }
  const ytg = d.yardsToGoal - gain;
  if (pass || gain >= d.distance) return { ...series, plays, drive: { ...fresh(d.offense, ytg, config, d.spotX), plays: d.plays + 1 }, last: { outcome: 'firstDown', yards: gain } };
  return { ...series, plays, drive: { ...d, distance: d.distance - gain, yardsToGoal: ytg, plays: d.plays + 1 }, last: { outcome: 'continue', yards: gain } };
}
