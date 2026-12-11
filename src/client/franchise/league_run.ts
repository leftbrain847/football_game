/**
 * Franchise games on the league's stepper (docs/decisions/one_game_loop.md, docs/decisions/franchise_live_games.md):
 * a season game is its `GameJob` run with the year's own context (`startJob`), exactly the game the league sim would
 * play for that job; an exhibition is a job outside the schedule on the same context. The game screen draws, watches
 * and plays that run (`runGame(…, { run })`), so watched and simmed snaps are the sim's, played snaps are rows, and the
 * finished game's result is the league's own. Pure: no DOM, no clock (the exhibition's seed is the caller's).
 */
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import type { GameResult, GameRun } from '../../league/match';
import { gameKey, type PlayedGame } from '../../league/myseason';
import { resumeYear, startYear, type YearJob } from '../../league/runner';
import { startJob, type GameContext, type GameJob } from '../../league/season';
import { checkpointIn, yearWorld } from '../../league/store/rewind';
import type { FranchiseState, TeamId } from '../../franchise/types';

/**
 * The year as the league sim picks it up from this file (src/client/league/sim.ts): from its checkpoint (the last
 * finished week, or the end of the regular season through the playoffs), else from the start of the year. Its
 * `context` is what every game due now is played with: the season's film, in-season charts and decision records.
 */
export function yearNow(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): YearJob {
  const w = yearWorld(state), cp = checkpointIn(state);
  return cp && cp.year === w.franchise.clock.year ? resumeYear(w, cfg, cp.season) : startYear(w, cfg);
}

/** The context the year's due games are played with, its play log on (the screen draws from the log). */
export const seasonContext = (state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameContext => ({ ...yearNow(state, cfg).context, log: true });

/** A season game as a run: the same game `playJob(context, job)` plays, one step at a time. */
export const seasonRun = (state: FranchiseState, job: GameJob, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameRun => startJob(seasonContext(state, cfg), job);

/**
 * An exhibition (`home` is you, the screen's team 0) as a run: the league's rules, clock, staffs (with this season's
 * film) and decision records, as a season game has them; both teams on their saved depth charts (no in-season chart
 * changes); whoever is hurt this season sits. No season or week: its play log isn't a season game's.
 */
export function exhibitionRun(state: FranchiseState, home: TeamId, away: TeamId, seed: number, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameRun {
  const y = yearNow(state, cfg);
  const ctx: GameContext = { ...y.context, log: true };
  delete ctx.charts;
  return startJob(ctx, { home, away, seed: seed >>> 0, injuries: y.season.injuries });
}

/**
 * Leave a run before its end: the rest of the game is simmed (every step the sim's own), and its result comes back.
 * Throws if the run is broken (a live step left open): then nothing should be saved.
 */
export function simRest(run: GameRun): GameResult {
  for (let guard = 0; !run.view().done && guard < 100_000; guard++) run.step();
  if (!run.view().done) throw new Error('the game did not finish');
  return run.finish();
}

/** A finished season game as the season keeps it (src/league/myseason/played.ts): the run's own score, box, snaps, plays and injuries. */
export function playedOfResult(state: FranchiseState, job: GameJob, r: GameResult): PlayedGame {
  if (r.home !== job.home || r.away !== job.away) throw new Error(`a ${r.away}@${r.home} result for the ${job.away}@${job.home} game`);
  return {
    key: gameKey(job), year: job.season ?? state.clock.year, week: job.week ?? 0, home: job.home, away: job.away,
    score: [r.score[0], r.score[1]], box: r.box, snaps: { ...r.snaps }, plays: r.plays, ...(r.injuries.length ? { injuries: [...r.injuries] } : {}),
  };
}
