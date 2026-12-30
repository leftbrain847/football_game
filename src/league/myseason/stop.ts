/**
 * Where a season-loop run stops (src/client/franchise/season.ts: Sim week, Sim to my next game, Sim to end of
 * season, the rest of the week after a played game). A stop is plain data, so the sim job can write it down and pick
 * the run up after a reload. It's looked at between weeks and before each playoff game, never in the middle of a week.
 * Pure.
 */
import type { TeamId } from '../../franchise/types';
import { pendingJobs, type YearJob } from '../runner';
import { PLAYOFF_WEEK, type GameJob } from '../season';
import { gameKey, playedFor, type PlayedGame } from './played';

export interface SeasonStop {
  /** The season this run is for (a stop never applies to another year's games). */
  year: number;
  /** The person's team. */
  team: TeamId;
  /** Stop before regular-season week `week` (and at the end of the regular season). */
  week?: number;
  /** Stop before the next game of the person's team that he hasn't played (but `skip`, which is simmed). */
  myGame?: boolean;
  /** A game of his to sim even with `myGame` (the one due when he asked to sim to his next game). */
  skip?: string;
  /** Stop when the season is over, before the offseason: the draft room (unless its picks are all in). */
  draft?: boolean;
  /** A run of several seasons: stop at every one's summer, not only the first's. */
  summers?: boolean;
  /** Of those, the one summer he left to his staff: not stopped at. */
  staffYear?: number;
}

export type StopWhy = 'week' | 'game' | 'draft' | 'summer';

const mine = (job: GameJob, team: TeamId): boolean => job.home === team || job.away === team;

/** A job the run must not play: the person's own unplayed game it stops at (`myGame`). */
export function heldJob(stop: SeasonStop | undefined, job: GameJob, played: Readonly<Record<string, PlayedGame>>): boolean {
  return !!stop?.myGame && job.season === stop.year && mine(job, stop.team) && !playedFor(played, job) && gameKey(job) !== stop.skip && !passed(stop, job, played);
}

/**
 * A playoff game of his that the run already got past: a pause part-way through the playoffs resumes from the regular
 * season's end and plays the bracket again (`pauseCheckpoint`), so an earlier round of his comes due again though he
 * reached a later one (his `skip`, or a game he played). It replays as it went; holding it again would stop the run
 * on it for ever, one round and the next by turns.
 */
function passed(stop: SeasonStop, job: GameJob, played: Readonly<Record<string, PlayedGame>>): boolean {
  const week = job.week ?? 0;
  if (week <= PLAYOFF_WEEK) return false;
  const later = (key: string): boolean => {
    const [y, w] = key.split(':');
    return Number(y) === stop.year && Number(w) > week;
  };
  return (stop.skip !== undefined && later(stop.skip)) || Object.values(played).some((g) => g.year === stop.year && g.week > week && (g.home === stop.team || g.away === stop.team));
}

/**
 * Should the run stop here, and why? `draftReady`: the draft room's picks for this offseason are all in (the run then
 * plays the offseason). `waits`: the summer waits for the person's word (../decide), not only his picks. Only between
 * weeks (a week in progress always finishes).
 */
export function stopHere(j: YearJob, stop: SeasonStop | undefined, played: Readonly<Record<string, PlayedGame>>, draftReady = false, waits = false): StopWhy | null {
  if (!stop || j.season.year !== stop.year) return null;
  if (j.stage === 'offseason') return stop.draft && !draftReady ? (waits ? 'summer' : 'draft') : null;
  if (j.stage === 'done') return null;
  if (j.stage === 'season' && j.week.length > 0) return null;
  const due = pendingJobs(j);
  if (stop.week !== undefined && (j.stage !== 'season' || j.season.week + 1 >= stop.week)) return 'week';
  if (due.some((job) => heldJob(stop, job, played))) return 'game';
  return null;
}
