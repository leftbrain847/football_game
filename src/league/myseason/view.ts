/**
 * The person's season as a screen reads it (src/client/franchise/season.ts): the league season as the file has it
 * (its checkpoint, or the season about to start), what's due next and which of it is his team's, and his schedule.
 * Cheap: no game is played and no world is built. Pure.
 */
import type { FranchiseState, TeamId } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { newSeason, playoffJobs, regularSeasonOver, seedConferences, weekJobs, type GameJob, type LeagueSeason } from '../season';
import { checkpointIn, type Bracket } from '../store/rewind';
import { playedOf, type PlayedGame } from './played';
import { myDueJob, teamSchedule, type ScheduleRow } from './schedule';
import { seasonDraftOf, type SeasonDraft } from './draft';

export type SeasonStage = 'preseason' | 'season' | 'playoffs' | 'offseason';

/**
 * What a season part played has next, in words: "week 7 next", then "playoffs", then "season over" (its offseason is
 * what is left). One place, so every screen that says it says the same.
 */
export const nextInSeason = (s: Pick<LeagueSeason, 'champion' | 'week' | 'schedule'>): string => (s.champion !== null ? 'season over' : regularSeasonOver(s as LeagueSeason) ? 'playoffs' : `week ${s.week + 1} next`);

export interface SeasonView {
  year: number;
  stage: SeasonStage;
  season: LeagueSeason;
  bracket: Bracket | null;
  /** The games due next: the rest of the week, or the next playoff game. */
  due: GameJob[];
  /** His team's game among them (null: a bye, or out of the playoffs). */
  mine: GameJob | null;
  played: Record<string, PlayedGame>;
  rows: ScheduleRow[];
  /** The offseason's draft room picks (stage offseason). */
  draft: SeasonDraft | null;
  /** In the playoffs (once the regular season is over), and still alive in them. */
  seeded: boolean;
  alive: boolean;
}

export function seasonView(state: FranchiseState, team: TeamId, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): SeasonView {
  const year = state.clock.year, cp = checkpointIn(state);
  const mineCp = cp && cp.year === year ? cp : null;
  const season = mineCp?.season ?? newSeason(state, cfg), bracket = mineCp?.bracket ?? null;
  let due: GameJob[] = [], stage: SeasonStage;
  if (season.champion !== null) stage = 'offseason';
  else if (!regularSeasonOver(season)) { stage = season.week === 0 ? 'preseason' : 'season'; due = weekJobs(state, season); }
  else {
    stage = 'playoffs';
    if (bracket) due = bracket.next ? [bracket.next] : [];
    else { const first = playoffJobs(state, season, cfg).next(); due = first.done ? [] : [first.value]; }
  }
  const seeded = regularSeasonOver(season) && (season.seeds ?? seedConferences(state, season, cfg)).some((c) => c.includes(team));
  const games = season.champion !== null ? season.playoffs : bracket?.games ?? [];
  const alive = seeded && season.champion === null && !games.some((g) => (g.home === team || g.away === team) && g.winner !== team);
  return { year, stage, season, bracket, due, mine: myDueJob(due, team), played: playedOf(state, year), rows: teamSchedule(season, team, bracket), draft: stage === 'offseason' ? seasonDraftOf(state, year) : null, seeded, alive };
}
