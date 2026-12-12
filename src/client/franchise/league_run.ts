/**
 * Franchise games on the league's stepper (docs/decisions/one_game_loop.md, docs/decisions/franchise_live_games.md):
 * a season game is its `GameJob` run with the year's own context (`startJob`), exactly the game the league sim would
 * play for that job; an exhibition is a job outside the schedule on the same context. The game screen draws, watches
 * and plays that run (`runGame(…, { run })`), so watched and simmed snaps are the sim's, played snaps are rows, and the
 * finished game's result is the league's own. No DOM, no clock (the exhibition's seed is the caller's).
 */
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import type { GameResult, GameRun } from '../../league/match';
import { gameKey, type PlayedGame } from '../../league/myseason';
import { resumeYear, startYear, type YearJob } from '../../league/runner';
import { startJob, type GameContext, type GameJob } from '../../league/season';
import { checkpointIn, usableCheckpoint, yearWorld } from '../../league/store/rewind';
import { leagueOf } from '../../league/saved';
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../../engine/src';
import type { FranchiseState, TeamId } from '../../franchise/types';

/**
 * The year as the league sim picks it up from this file (src/client/league/sim.ts), by the sim's own rule
 * (`usableCheckpoint`): from its checkpoint (the last finished week, or the end of the regular season through the
 * playoffs), else, with no checkpoint for this year, from its start. Its `context` is what every game due now is
 * played with: the season's film, in-season charts and decision records. Null when the file has this year's
 * checkpoint but the sim would not use it (the world changed under it, e.g. a depth chart edit): the sim then plays
 * the year again from week 1, so the context of a game due now isn't known without simming those weeks.
 * (The sim also starts over when the plays store lacks a week's log; with the same world that replays to the same
 * season, so the context is this one: `test/franchise/league_run.test.ts`, stepped year vs resumed.)
 */
export function yearNow(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): YearJob | null {
  const w = yearWorld(state), cp = usableCheckpoint(state, w);
  if (cp) return resumeYear(w, cfg, cp.season);
  return checkpointIn(state)?.year === w.franchise.clock.year ? null : startYear(w, cfg);
}

/** The context the year's due games are played with, its play log on (the screen draws from the log); null as `yearNow`. */
export function seasonContext(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameContext | null {
  const y = yearNow(state, cfg);
  return y ? { ...y.context, log: true } : null;
}

/** A season game as a run: the same game `playJob(context, job)` plays, one step at a time. Throws when `yearNow` can't tell its context. */
export function seasonRun(state: FranchiseState, job: GameJob, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameRun {
  const ctx = seasonContext(state, cfg);
  if (!ctx) throw new Error('the season has changed since it was last simmed: sim on to play this game on the league\'s run');
  return startJob(ctx, job);
}

/**
 * The engine config a job is played under, as `startYear` + `startJob` build it (the sim's engine settings, the
 * league's rules, the job's own: a playoff game's overtime), without building the year: cheap.
 */
export function jobBase(state: FranchiseState, job: Pick<GameJob, 'engine'>, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameConfig {
  // `worldOf`: the saved league's rules, or a new world's (none).
  const engine = deepMerge(cfg.game.engine as GameConfig, (leagueOf(state)?.rules ?? {}) as GameConfig) as DeepPartial<GameConfig>;
  return deepMerge(deepMerge(DEFAULT_GAME_CONFIG, engine), job.engine ?? {});
}

/**
 * How the screen plays your season game: on the league's run, home or away (`seat`: your team in the run, 1 when you
 * are its away team; the screen is seated there, `runGame`'s `seat`), or on its own loop with the job's seed and the
 * league's config (`jobBase`: rules and clock) when it can't: a season the sim would play again first (`yearNow`
 * null), or a run that fails to start.
 */
export type SeasonGame = { kind: 'run'; run: GameRun; seat: 0 | 1 } | { kind: 'own'; seed: number; base: GameConfig; why: 'stale' | 'failed' };

export function seasonGame(state: FranchiseState, job: GameJob, me: TeamId, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): SeasonGame {
  const own = (why: 'stale' | 'failed'): SeasonGame => ({ kind: 'own', seed: job.seed, base: jobBase(state, job, cfg), why });
  if (job.home !== me && job.away !== me) throw new Error(`${me} doesn't play in the ${job.away}@${job.home} game`);
  try {
    const ctx = seasonContext(state, cfg);
    return ctx ? { kind: 'run', run: startJob(ctx, job), seat: job.home === me ? 0 : 1 } : own('stale');
  } catch (e) {
    console.warn('the league run did not start; the screen plays the game itself', e);
    return own('failed');
  }
}

/**
 * An exhibition (`home` is you, the screen's team 0) as a run: the league's rules, clock, staffs (with this season's
 * film) and decision records, as a season game has them; both teams on their saved depth charts (no in-season chart
 * changes); whoever is hurt this season sits. No season or week: its play log isn't a season game's.
 */
export function exhibitionRun(state: FranchiseState, home: TeamId, away: TeamId, seed: number, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameRun {
  // A season the sim would play again first: its checkpoint as it stands (an exhibition isn't a season game).
  const w = yearWorld(state), cp = checkpointIn(state);
  const y = yearNow(state, cfg) ?? resumeYear(w, cfg, cp!.season);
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
