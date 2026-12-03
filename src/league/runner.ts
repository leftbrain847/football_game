/**
 * `simYear` in small steps, so a screen can show progress and stay responsive between them: one regular-season game
 * per step, then one playoff game per step, then the offseason. The same world comes out as `simYear` gives, bit for bit (a test
 * holds it): a week's games all see the franchise as the week began and are folded in with `applyWeek`. Pure and
 * seeded; a job is stepped forward once (the playoffs run on a generator, so don't step the same job twice).
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import type { GameResult } from './match';
import { playGame } from './match';
import { applyWeek, gameSeed, newSeason, nextWeekGames, playoffSteps, regularSeasonOver, staffsOf, weekState, type LeagueSeason } from './season';
import { afterSeason, coachingOf, type LeagueWorld } from './world';

export type YearStage = 'season' | 'playoffs' | 'offseason' | 'done';

export interface YearJob {
  /** The world as the year began (the result replaces it). */
  start: LeagueWorld;
  ruled: LeagueSimConfig;
  cfg: LeagueSimConfig;
  season: LeagueSeason;
  /** This week's results so far (folded in once the week is complete). */
  week: GameResult[];
  stage: YearStage;
  /** The postseason in progress, and its games played so far. */
  playoffs: { steps: Generator<number, LeagueSeason, void>; played: number } | null;
  /** The finished world (stage `done`). */
  world: LeagueWorld | null;
}

/** A year ready to play. */
export function startYear(w: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): YearJob {
  const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } };
  const season = newSeason(w.franchise, ruled);
  return { start: w, ruled, cfg, season, week: [], stage: regularSeasonOver(season) ? 'playoffs' : 'season', playoffs: null, world: null };
}

/** One step: the next regular-season game, or the whole postseason, or the offseason. */
export function stepYear(j: YearJob): YearJob {
  const w = j.start, coaching = coachingOf(w);
  if (j.stage === 'season') {
    const games = nextWeekGames(j.season), g = games[j.week.length];
    if (!g) { const season = applyWeek(w.franchise, j.season, j.week); return { ...j, season, week: [], stage: regularSeasonOver(season) ? 'playoffs' : 'season' }; }
    const staffs = staffsOf(coaching, g.home, g.away);
    const r = playGame(weekState(w.franchise, j.season), g.home, g.away, gameSeed(w.franchise, j.season.year, g.id), { config: j.ruled.game, ...(staffs && coaching ? { staffs, ep: coaching.ep } : {}) });
    const week = [...j.week, r];
    if (week.length < games.length) return { ...j, week };
    const season = applyWeek(w.franchise, j.season, week);
    return { ...j, season, week: [], stage: regularSeasonOver(season) ? 'playoffs' : 'season' };
  }
  if (j.stage === 'playoffs') {
    const steps = j.playoffs?.steps ?? playoffSteps(w.franchise, j.season, j.ruled, coaching), r = steps.next();
    return r.done ? { ...j, season: r.value, playoffs: null, stage: 'offseason' } : { ...j, playoffs: { steps, played: r.value } };
  }
  if (j.stage === 'offseason') return { ...j, world: afterSeason(w, j.season, j.ruled, j.cfg), stage: 'done' };
  return j;
}

/** Playoff games a season has: every team but the champion loses once. */
export function playoffGames(j: Pick<YearJob, 'start' | 'ruled'>): number {
  const confs = j.start.franchise.league.conferences.length || 1, teams = j.start.franchise.league.teams.length;
  return Math.max(0, Math.min(j.ruled.playoffs.perConference, Math.floor(teams / confs)) * confs - 1);
}

/**
 * How far along the year is (0–1). Each regular-season week counts one (its games in step), the postseason one per
 * round's worth of games (a week each), the offseason one.
 */
export function yearProgress(j: YearJob): { share: number; week: number; weeks: number; stage: YearStage } {
  const weeks = j.season.schedule.weeks, rounds = Math.max(1, j.season.rounds), total = weeks + rounds + 1;
  const done = j.stage === 'season' ? j.season.week + j.week.length / Math.max(1, nextWeekGames(j.season).length)
    : j.stage === 'playoffs' ? weeks + (rounds * (j.playoffs?.played ?? 0)) / Math.max(1, playoffGames(j))
      : j.stage === 'offseason' ? weeks + rounds : total;
  return { share: Math.min(1, done / total), week: Math.min(weeks, j.season.week + 1), weeks, stage: j.stage };
}
