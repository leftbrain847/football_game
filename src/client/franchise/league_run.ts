/**
 * Franchise games on the league's stepper (docs/decisions/one_game_loop.md, docs/decisions/franchise_live_games.md):
 * a season game is its `GameJob` run with the year's own context (`startJob`), exactly the game the league sim would
 * play for that job; an exhibition is a job outside the schedule on the same context. The game screen draws, watches
 * and plays that run (`runGame(…, { run })`), so watched and simmed snaps are the sim's, played snaps are rows, and the
 * finished game's result is the league's own. No DOM, no clock (the exhibition's seed is the caller's).
 */
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import type { GameResult, GameRun } from '../../league/match';
import { filmNow, filmOf, gameKey, type PlayedGame } from '../../league/myseason';
import { resumeYear, startYear, type YearJob } from '../../league/runner';
import { startJob, type GameContext, type GameJob } from '../../league/season';
import { carryYear, usableCheckpoint, yearWorld } from '../../league/store/rewind';
import { adaptNow, leagueOf } from '../../league/saved';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, type DeepPartial, type GameConfig } from '../../../engine/src';
import { DEFAULT_ONE_EP, epRulesKey, epTable, leagueEpaConfig, tableLayer } from '../../league/adapt/ep_table';
import { seasonEp } from '../../league/ep_bootstrap';
import type { FranchiseState, TeamId } from '../../franchise/types';

/**
 * The year as the league sim picks it up from this file (src/client/league/sim.ts), by the sim's own rules: the year
 * carried on first (`carryYear`: a world changed since the last saved week, e.g. a depth chart edit or a rule, goes on
 * from the next game, never replaying games already played; docs/decisions/played_games_stay.md), then from its
 * checkpoint (`usableCheckpoint`: the last finished week, or the end of the regular season through the playoffs),
 * else, with no checkpoint for this year, from its start. Its `context` is what every game due now is played with: the
 * season's film, in-season charts and decision records, under the world as it is now. (The sim also starts over when
 * the plays store lacks a week's log of a year never changed; with the same world that replays to the same season, so
 * the context is this one: `test/franchise/league_run.test.ts`, stepped year vs resumed.)
 */
export function yearNow(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): YearJob {
  const w = yearWorld(state), cp = usableCheckpoint(carryYear(state, w), w);
  return cp ? resumeYear(w, cfg, cp.season) : startYear(w, cfg);
}

/** The context the year's due games are played with, its play log on (the screen draws from the log). */
export function seasonContext(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameContext {
  return { ...yearNow(state, cfg).context, log: true };
}

/** A season game as a run: the same game `playJob(context, job)` plays, one step at a time. */
export function seasonRun(state: FranchiseState, job: GameJob, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameRun {
  return startJob({ ...seasonContext(state, cfg), live: true }, job);
}

/**
 * The engine config a job is played under, as `startYear` + `startJob` build it (the sim's engine settings, the
 * league's rules, the job's own: a playoff game's overtime, and the league's expected-points table as its file holds
 * it), without building the year: cheap.
 */
export function jobBase(state: FranchiseState, job: Pick<GameJob, 'engine'>, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameConfig {
  // `worldOf`: the saved league's rules, or a new world's (none).
  const league = leagueOf(state), engine = deepMerge(cfg.game.engine as GameConfig, (league?.rules ?? {}) as GameConfig) as DeepPartial<GameConfig>;
  const ruled = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, engine), job.engine ?? {});
  // One expected-points table (src/league/adapt/ep_table.ts): the run is played on the league's table, so this is too.
  // Read only: the league's film of this game and the start its file holds for this year (`LeagueWorld.ep`; the screen
  // learns the rules and saves them before it opens a game, src/client/league/learn_first.ts). A file that holds no
  // start where the run would work one out gets its film alone (none: the engine's table at the rules' scoring).
  const one = cfg.game.oneEp ?? DEFAULT_ONE_EP;
  if (!one.enabled) return ruled;
  const key = epRulesKey(engine), adapt = adaptNow(state), kept = league?.ep, start = kept && kept.year === state.clock.year && kept.key === key ? kept : undefined;
  const r = resolveConfig(ruled), layer = tableLayer(epTable(adapt ? seasonEp(adapt, start, key) : {}, r, leagueEpaConfig(r), one), r, one);
  return layer ? deepMerge(ruled, layer) : ruled;
}

/**
 * How the screen plays your season game: on the league's run, home or away (`seat`: your team in the run, 1 when you
 * are its away team; the screen is seated there, `runGame`'s `seat`). Only if the run fails to start (an error, not
 * expected) does the screen play it on its own loop with the job's seed and the league's config (`jobBase`: rules
 * and clock); a game left part-way there doesn't count.
 */
export type SeasonGame = { kind: 'run'; run: GameRun; seat: 0 | 1 } | { kind: 'own'; seed: number; base: GameConfig; why: 'failed' };

export function seasonGame(state: FranchiseState, job: GameJob, me: TeamId, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): SeasonGame {
  if (job.home !== me && job.away !== me) throw new Error(`${me} doesn't play in the ${job.away}@${job.home} game`);
  try {
    return { kind: 'run', run: seasonRun(state, job, cfg), seat: job.home === me ? 0 : 1 };
  } catch (e) {
    console.warn('the league run did not start; the screen plays the game itself', e);
    return { kind: 'own', seed: job.seed, base: jobBase(state, job, cfg), why: 'failed' };
  }
}

/**
 * An exhibition (`home` is you, the screen's team 0) as a run: the league's rules, clock, staffs (with this season's
 * film) and decision records, as a season game has them; both teams on their saved depth charts (no in-season chart
 * changes); whoever is hurt this season sits. No season or week: its play log isn't a season game's.
 */
export function exhibitionRun(state: FranchiseState, home: TeamId, away: TeamId, seed: number, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): GameRun {
  const y = yearNow(state, cfg);
  const ctx: GameContext = { ...y.context, log: true, live: true };
  delete ctx.charts;
  // The games you have played whose film the season doesn't hold yet (this week's, the playoffs') are watched too.
  if (ctx.film) ctx.film = filmNow(state) ?? ctx.film;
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
    score: [r.score[0], r.score[1]], box: r.box, snaps: { ...r.snaps }, plays: r.plays, ...(r.overtime ? { overtime: true } : {}), ...(r.injuries.length ? { injuries: [...r.injuries] } : {}), film: filmOf(r.tape),
  };
}
