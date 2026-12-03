/**
 * A league that runs itself: a franchise (every team AI-run), its history and the careers of the players in it.
 * `simYear` plays a season (every snap by the engine), writes it into the history, then runs the offseason
 * (offseason.ts). Pure and seeded: the same world simmed the same number of years is the same, bit for bit.
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_FRANCHISE_CONFIG, type FranchiseConfig } from '../franchise/config';
import { fullName } from '../franchise/player';
import type { FranchiseState, PlayerId } from '../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import { addCareers, isNotable, summarize, type CareerTotals, type HallEntry, type SeasonSummary } from './history';
import { aiTrades, developAll, freeAgency, freeAgents, rebuildDepthCharts, retirements, runDraft } from './offseason';
import { playSeason, rankTeams, type LeagueSeason } from './season';

export interface LeagueWorld {
  kind: 'league-world';
  version: number;
  franchise: FranchiseState;
  history: SeasonSummary[];
  /** Careers of players still in the league. */
  careers: Record<PlayerId, CareerTotals>;
  /** Notable players who retired. */
  hall: HallEntry[];
  /** Free agents: seasons in a row nobody signed them. */
  unsigned: Record<PlayerId, number>;
  /** The commissioner's rulebook: overrides on the engine's game (rules, physics, bodies), from the next season on. */
  rules: DeepPartial<GameConfig>;
}

export const LEAGUE_WORLD_VERSION = 1;

export function newWorld(franchise: FranchiseState): LeagueWorld {
  return { kind: 'league-world', version: LEAGUE_WORLD_VERSION, franchise: rebuildDepthCharts({ ...franchise, userTeamId: null }), history: [], careers: {}, hall: [], unsigned: {}, rules: {} };
}

/** The offseason after `season`, from the season's final state to the next season's opening day. */
export function offseason(w: LeagueWorld, season: LeagueSeason, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): { world: LeagueWorld; moves: SeasonSummary['moves'] } {
  const year = season.year + 1;
  let f: FranchiseState = { ...w.franchise, clock: { year, phase: 'offseason', week: 0 } };
  f = developAll(f, cfg, fcfg);
  const r = retirements(f, w.unsigned, cfg, fcfg);
  f = r.state;
  const careers = { ...w.careers }, hall = [...w.hall];
  for (const p of r.retired) {
    const c = careers[p.id];
    delete careers[p.id];
    if (c && isNotable(c, cfg)) hall.push({ id: p.id, name: fullName(p), pos: p.position, first: c.first, last: c.last, gp: c.gp, line: c.line, teams: c.teams });
  }
  // Worst record first (ties by the season's tiebreakers, reversed); the champion picks last.
  const ranked = rankTeams(f, season, f.league.teams.map((t) => t.id));
  const order = [...ranked].reverse();
  if (season.champion) { order.splice(order.indexOf(season.champion), 1); order.push(season.champion); }
  f = runDraft(f, order);
  // Everyone else aged a year already: a player with no experience drafted this year is a rookie from this class.
  const drafted = Object.values(f.players).filter((p) => p.experience === 0 && p.draft?.year === season.year).length;
  f = freeAgency(f, order, cfg, fcfg);
  const t = aiTrades(f, order, cfg, fcfg);
  f = rebuildDepthCharts(t.state);
  const unsigned: Record<PlayerId, number> = {};
  for (const id of freeAgents(f)) unsigned[id] = (w.unsigned[id] ?? 0) + 1;
  return { world: { ...w, franchise: { ...f, clock: { year, phase: 'preseason', week: 0 } }, careers, hall, unsigned }, moves: { retired: r.retired.length, drafted, trades: t.trades.length } };
}

/** One year: the season, then the offseason. `onWeek` sees each week as it's played (the broadcast). */
export function simYear(w: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, onWeek?: (s: LeagueSeason) => void, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): LeagueWorld {
  const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } };
  const season = playSeason(w.franchise, ruled, onWeek);
  const summary = summarize(w.franchise, season, ruled, w.rules);
  const withCareers = { ...w, careers: addCareers(w.careers, season) };
  const o = offseason(withCareers, season, cfg, fcfg);
  return { ...o.world, history: [...w.history, { ...summary, moves: o.moves }] };
}

export function simYears(w: LeagueWorld, n: number, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, onYear?: (w: LeagueWorld) => void): LeagueWorld {
  let x = w;
  for (let i = 0; i < n; i++) { x = simYear(x, cfg); onYear?.(x); }
  return x;
}

/** Change the rulebook from the next season on (merged over the current rules). */
export const setRules = (w: LeagueWorld, rules: DeepPartial<GameConfig>): LeagueWorld => ({ ...w, rules: deepMerge(w.rules as GameConfig, rules) as DeepPartial<GameConfig> });
