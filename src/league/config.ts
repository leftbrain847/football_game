/**
 * The self-running league's settings: every number src/league reads, each with its documented default. Nothing in
 * src/league hard-codes a count, a chance or a weight.
 */
import type { DeepPartial, GameConfig } from '../../engine/src';
import { DEFAULT_CALENDAR, type CalendarConfig } from '../franchise/config';
import { DEFAULT_SCHEDULE_CONFIG, type ScheduleConfig } from '../franchise/season';
import type { RatingKey } from '../../engine/src';
import type { Position } from '../franchise/positions';

export interface GameSimConfig {
  /** Engine overrides for league games (full-length quarters by default: a season's numbers read like a real one). */
  engine: DeepPartial<GameConfig>;
  /** Snaps after which a game is called (a guard against a clock that never runs out; never reached in practice). */
  maxPlays: number;
  /** A snap succeeds when it gains this share of the distance on 1st, 2nd, 3rd (and 4th) down. */
  success: number[];
  /** Ball carriers are grouped by weight in bins this wide (lb) for what-worked tables. */
  weightBinLb: number;
}

export interface AgingConfig {
  /**
   * A growing player's yearly gain in overall is his curve's `growthPerYear` times this share: `base` plus `workEthic`
   * times his work ethic (0–100, as a share), plus a seeded normal spread of `sd` points. Never past his potential.
   */
  growth: { base: number; workEthic: number; sd: number; window: { min: number; max: number } };
  /** At his peak: a seeded drift of `sd` points a year, either way. */
  peakSd: number;
  /** Declining: his curve's `declinePerYear` times (`base` + `perYear` × years past the decline age), spread `sd`. */
  decline: { base: number; perYear: number; sd: number };
  /** Ratings that fade first and come back least (legs): they get `extra` times the decline and `growthShare` of growth. */
  physical: { keys: RatingKey[]; extra: number; growthShare: number };
  /** Change in a rating not in the position's overall, as a share of the overall change (a QB's tackling barely moves). */
  offOverallShare: number;
  /** Pounds a year a player's weight drifts: up to `perYearMax`, seeded, more likely up after his peak. */
  weight: { perYearMax: number; upAfterPeak: number };
}

export interface RetirementConfig {
  /** Each year past his decline age adds this much to his chance of retiring (from `base`). */
  base: number;
  perYearPastDecline: number;
  /** A player whose overall has fallen this far below his position's starter average is likelier to go: per point. */
  perPointBelow: number;
  /** The overall a starter at his position averages (the yardstick for `perPointBelow`). */
  starterOverall: number;
  /** A free agent no team signed for this many seasons retires. */
  unsignedSeasons: number;
  /** Never retires before this age (rookies get their chance). */
  minAge: number;
}

export interface FreeAgencyConfig {
  /** Rounds of signings: each round, every team short at a position signs the best free agent there it can see. */
  rounds: number;
  /** A team signs a free agent beyond its needs when his overall beats its worst player at his position by this much. */
  upgradeBy: number;
  /** Fill the practice squad up to this many from what's left. */
  practiceFill: number;
}

export interface AiTradeConfig {
  /** Trades each team proposes in an offseason (the partner is seeded). */
  attemptsPerTeam: number;
  /** Starters per position: a team's strength at a spot is the mean overall of this many best players there. */
  starters: Record<Position, number>;
}

export interface PlayoffConfig {
  /** Teams per conference that make it (division winners first, then the best records). */
  perConference: number;
  /** Top seeds per conference who skip the first round. */
  byes: number;
  /** Overtime periods a playoff game may take (someone must win; past them the higher seed goes through). */
  overtimePeriods: number;
}

export interface HistoryConfig {
  /** Leaders kept per stat per season. */
  leadersPerStat: number;
  /** A retired player is kept in the history when his career reached this many games... */
  notableGames: number;
  /** Matchups (defensive call against play) are kept for plays with at least this share of a season's snaps. */
  matchupShare: number;
  /** ...or any of these career totals. */
  notableTotals: Partial<Record<'py' | 'ry' | 'cy' | 'tk' | 'sk' | 'ik', number>>;
}

export interface LeagueSimConfig {
  game: GameSimConfig;
  /** Weeks of the regular season (the schedule fits its games and byes into them). */
  calendar: CalendarConfig;
  schedule: ScheduleConfig;
  aging: AgingConfig;
  retirement: RetirementConfig;
  freeAgency: FreeAgencyConfig;
  trades: AiTradeConfig;
  playoffs: PlayoffConfig;
  history: HistoryConfig;
}

export const DEFAULT_LEAGUE_SIM_CONFIG: LeagueSimConfig = {
  game: { engine: { clock: { quarterSeconds: 900 } }, maxPlays: 1000, success: [0.4, 0.6, 1, 1], weightBinLb: 10 },
  calendar: DEFAULT_CALENDAR,
  schedule: DEFAULT_SCHEDULE_CONFIG,
  aging: {
    growth: { base: 0.55, workEthic: 0.6, sd: 1.2, window: { min: 0.4, max: 1.3 } },
    peakSd: 0.8,
    decline: { base: 0.7, perYear: 0.15, sd: 1 },
    physical: { keys: ['speed', 'acceleration', 'agility'], extra: 1.5, growthShare: 0.4 },
    offOverallShare: 0.3,
    weight: { perYearMax: 4, upAfterPeak: 0.7 },
  },
  retirement: { base: 0.08, perYearPastDecline: 0.1, perPointBelow: 0.02, starterOverall: 70, unsignedSeasons: 2, minAge: 25 },
  freeAgency: { rounds: 3, upgradeBy: 4, practiceFill: 10 },
  trades: { attemptsPerTeam: 1, starters: { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, DE: 2, DT: 2, LB: 3, CB: 2, S: 2, K: 1, P: 1 } },
  playoffs: { perConference: 7, byes: 1, overtimePeriods: 10 },
  history: { leadersPerStat: 3, matchupShare: 0.01, notableGames: 120, notableTotals: { py: 25000, ry: 6000, cy: 6000, tk: 600, sk: 60, ik: 30 } },
};
