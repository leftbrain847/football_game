/**
 * The self-running league's settings: every number src/league reads, each with its documented default. Nothing in
 * src/league hard-codes a count, a chance or a weight.
 */
import type { SharedFilmConfig } from './shared_film';
import { DEFAULT_TAPE_SEASONS } from './film';
import { NEXT_ALL_ON, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_CALENDAR, type CalendarConfig } from '../franchise/config';
import { DEFAULT_SCHEDULE_CONFIG, type ScheduleConfig } from '../franchise/season';
import type { RatingKey } from '../../engine/src';
import type { Position } from '../franchise/positions';
import type { ChartSlot } from '../franchise/chart';
import type { TraitId } from '../franchise/config';
import { DEFAULT_CONTRACT_CONFIG, type ContractConfig } from '../franchise/contracts/config';
import type { UsageConfig } from './usage/config';
import type { AudibleConfig } from './adapt/audible';
import type { InGameConfig } from './adapt/ingame';
import type { LandingConfig } from './adapt/landing';
import type { DefenseEvoConfig } from './adapt/defense_evo_config';
import type { DefenseIdeasConfig } from './adapt/defense_ideas';
import type { LineCheckConfig } from './adapt/line';
import type { LateConfig } from './adapt/late';
import type { OneEpConfig } from './adapt/ep_table';

/** One league switch for a group of Next gameplay features the game loop itself has to run (docs/decisions/next_gameplay.md). */
export interface LoopFeatureConfig { enabled: boolean }
/** Conditions (`next.wx`): every league game's sky on every snap, and both teams' stamina through it. On since 2026-12-27 (docs/decisions/switch_on_2.md); a season snapshot always writes it (store/season_log.ts `configOfSnapshot`). */
export const DEFAULT_CONDITIONS_CONFIG: LoopFeatureConfig = { enabled: true };
/** Kicking (`next.ki`): kickoff and punt returns played as snaps, and the late onside kick. On since 2026-12-29 (docs/decisions/kick_returns.md). */
export const DEFAULT_KICKING_CONFIG: LoopFeatureConfig = { enabled: true };
/**
 * Kicks go on the box score of the man who kicked them (`tallyKick`), so seasons, careers, leaders and the hall count them.
 * It only writes down what happened: no score, play or roster moves with it (docs/decisions/kicking_stats.md). Off until its re-pin.
 */
export const DEFAULT_KICK_STATS: LoopFeatureConfig = { enabled: false };

export interface GameSimConfig {
  /** Conditions in every league game (match.ts). Absent: `DEFAULT_CONDITIONS_CONFIG` (on as shipped since 2026-12-27). Also needs the engine's `next.wx.enabled`. */
  conditions?: LoopFeatureConfig;
  /** Returns as snaps and the onside kick in every league game (match.ts). Absent: `DEFAULT_KICKING_CONFIG` (on since 2026-12-29). Also needs `next.ki.enabled`. */
  kicking?: LoopFeatureConfig;
  /** Kicking stats in the box score (match.ts). Absent: `DEFAULT_KICK_STATS`. */
  kickStats?: LoopFeatureConfig;
  /** Reading the game in front of you (./adapt/ingame.ts, docs/decisions/in_game_reads.md). Absent: `DEFAULT_INGAME_CONFIG` (on as shipped since 2026-12-27; a season snapshot always writes it, store/season_log.ts `configOfSnapshot`). */
  ingame?: InGameConfig;
  /** Where each throw comes down goes on film (./adapt/landing.ts, docs/decisions/defenses_learn.md). Absent: `DEFAULT_LANDING_CONFIG` (off). */
  landing?: LandingConfig;
  /** Staffs draw up their own defenses where their film says they're hit, practice them and keep what gives up fewer points (./adapt/defense_learn.ts). On, throws are filmed too. Absent: `DEFAULT_DEFENSE_IDEAS` (off). */
  defenseIdeas?: DefenseIdeasConfig;
  /** Defenses evolve the way offenses do: a book of whole defenses a staff, with ideas, practice, film, copying and a trim (./adapt/defense_evo.ts, docs/decisions/defenses_evolve.md). On, it stands in for `defenseIdeas`. Absent: `DEFAULT_DEFENSE_EVO` (on; a season snapshot writes it, and one that doesn't was played with it off). */
  defenseEvo?: DefenseEvoConfig;
  /** The check at the line (./adapt/line.ts, docs/decisions/league_checks.md). Absent: `DEFAULT_LINE_CHECK_CONFIG` (on as shipped since 2026-12-27). */
  lineCheck?: LineCheckConfig;
  /** The end of a half (./adapt/late.ts, docs/decisions/league_checks.md). Absent: `DEFAULT_LATE_CONFIG` (on as shipped since 2026-12-27). */
  late?: LateConfig;
  /** Count house-rule points in a snap's EPA (`rulePoints`, adapt/epa.ts). Absent: `DEFAULT_EPA_CONFIG.rulePoints` (on since its re-pin, 2026-12-25). */
  rulePoints?: boolean;
  /** Engine overrides for league games (full-length quarters by default: a season's numbers read like a real one). */
  engine: DeepPartial<GameConfig>;
  /** Snaps after which a game is called (a guard against a clock that never runs out; never reached in practice). */
  maxPlays: number;
  /** A snap succeeds when it gains this share of the distance on 1st, 2nd, 3rd (and 4th) down. */
  success: number[];
  /** Ball carriers are grouped by weight in bins this wide (lb) for what-worked tables. */
  weightBinLb: number;
  injury: InjuryConfig;
  rotation: RotationConfig;
  /**
   * Game plans by team (J, 2026-12-07, the gauntlet's season stages): a team's engine caller with `runShift` added to
   * its run chance (held to 0.05–0.95) and its go chart × `risk`. Absent (every league): the callers as ever.
   */
  plans?: Readonly<Record<string, GamePlan>>;
  /**
   * AI audibles at the line (A7, #241): an adaptive staff's offense changes a route, a man in motion or the carrier by what
   * the defense shows. Absent: `DEFAULT_AUDIBLE_CONFIG` (on); `{ ...DEFAULT_AUDIBLE_CONFIG, enabled: false }` is the football before.
   */
  audible?: AudibleConfig;
  /**
   * What the league has learned, shared with every player (./shared_film.ts): each player's decisions start from what
   * each choice has earned players at his position. Absent: `DEFAULT_SHARED_FILM`.
   */
  sharedFilm?: SharedFilmConfig;
  /**
   * One expected-points source (./adapt/ep_table.ts, docs/decisions/one_expected_points.md): the engine's deciders and the
   * league's read the league's own fitted expected points under its rules. Absent: `DEFAULT_ONE_EP` (on as shipped since 2026-12-27; off: every game as before).
   */
  oneEp?: OneEpConfig;
}

/** A team's game plan on the engine's own levers (see `GameSimConfig.plans`). */
export interface GamePlan { runShift: number; risk: number }

/** What kind of contact a player was in on a snap (match.ts reads them off the engine's events). */
export type ContactKind = 'tackled' | 'tackler' | 'sacked' | 'missed' | 'engaged';
export type InjuryTier = 'game' | 'short' | 'mid' | 'season';
export const INJURY_TIERS: readonly InjuryTier[] = ['game', 'short', 'mid', 'season'];

/**
 * Injuries from contact. After every snap each player in contact rolls once per contact: `contact[kind]` times his
 * factors. The hit: `(the other man's weight / his own) ^ massExp`, times `(closing speed / refSpeedYps) ^ speedExp`
 * for contacts with `speed` on (the two men's speeds just before contact), clamped to `impact`. Age adds `age.perYear`
 * for every year past `age.from`. Traits multiply (`traits`). A hit player leaves the game; how long he's out comes
 * from `severity`. Defaults are tuned so a 17-game season gives a team roughly what a pro team sees (PR: measured).
 */
export interface InjuryConfig {
  contact: Record<ContactKind, { base: number; speed: boolean }>;
  massExp: number;
  speedExp: number;
  refSpeedYps: number;
  impact: { min: number; max: number };
  age: { from: number; perYear: number };
  traits: Partial<Record<TraitId, number>>;
  /**
   * How bad, by share (sums to 1): `game` = leaves this game only; `short`/`mid` = out for `weeks` (inclusive range,
   * seeded); `season` = out for what's left of the season plus 0–`weeks[1]` more weeks (a late one carries into the
   * next season past the offseason's healing). `kinds` = what it is (ids read as words: `torn_ACL` → "torn ACL").
   */
  severity: Record<InjuryTier, { share: number; weeks: [number, number]; kinds: string[] }>;
  /** Weeks of healing an offseason gives: injuries longer than this carry into the next season. */
  offseasonWeeks: number;
  /** An injury out at least this many weeks is remembered in his career (and his return). */
  momentMinWeeks: number;
}

/**
 * Rotation: the starter in these depth chart slots sits a snap with chance `1 − share` (when the slot has a healthy
 * backup), so a lead back takes about `share` of the snaps and the line rotates. Seeded per snap and player.
 */
export type RotationConfig = Partial<Record<ChartSlot, number>>;

export const DEFAULT_INJURY_CONFIG: InjuryConfig = {
  contact: {
    // Scaled to about 9 injuries a team a season, 5 of them costing a game or more (a 32-team season, seed 7).
    tackled: { base: 0.00135, speed: true },
    tackler: { base: 0.0009, speed: true },
    sacked: { base: 0.003, speed: true },
    missed: { base: 0.00075, speed: true },
    engaged: { base: 0.000225, speed: false },
  },
  massExp: 1,
  speedExp: 1,
  refSpeedYps: 5,
  impact: { min: 0.4, max: 3 },
  age: { from: 28, perYear: 0.06 },
  traits: { brittle: 1.8, iron_man: 0.45 },
  severity: {
    game: { share: 0.43, weeks: [0, 0], kinds: ['stinger', 'bruised_knee', 'hip_pointer', 'rib_bruise'] },
    short: { share: 0.3, weeks: [1, 3], kinds: ['sprained_ankle', 'hamstring_strain', 'concussion', 'shoulder_sprain'] },
    mid: { share: 0.15, weeks: [4, 8], kinds: ['high_ankle_sprain', 'sprained_MCL', 'broken_hand', 'separated_shoulder'] },
    season: { share: 0.12, weeks: [0, 30], kinds: ['torn_ACL', 'broken_leg', 'torn_Achilles', 'torn_pectoral'] },
  },
  offseasonWeeks: 26,
  momentMinWeeks: 1,
};

export const DEFAULT_ROTATION: RotationConfig = { RB: 0.65, LE: 0.75, RE: 0.75, LDT: 0.7, RDT: 0.7, X: 0.9, Z: 0.9, H: 0.85 };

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
  /**
   * The other teams' own trades and draft boards read each team's style off its calls that season (./called_scheme.ts),
   * as the person's trade sheet always does. Absent: off, a style drawn from the seed (turning it on moves league results).
   */
  calledSchemes?: boolean;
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
  /** Seasons that keep their full film (film.ts); older ones keep each play's line and how many teams ran it. */
  tapeSeasons: number;
  /** Seasons whose transactions and weekly depth charts the world keeps (transactions.ts). */
  ledgerSeasons?: number;
}

import type { AdjustedConfig } from './adjusted/config';
import type { FreakClassConfig } from '../franchise/outliers';
import type { CoachingConfig } from './mind/coaching';
import type { TrialConfig } from './learning/trial_config';
import type { MentorConfig } from './mind/mentor';
import type { MovedSnapsConfig } from './moved_snaps';
import type { StayConfig } from './mind/stay';
import type { WordConfig } from './mind/word';
import type { WriterConfig } from './writer/types';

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
  /** Who learns a position from simmed snaps (./moved_snaps.ts); absent: the men the person moved. */
  movedSnaps?: MovedSnapsConfig;
  /** Contracts and the salary cap (franchise/contracts); absent: no cap (free agency signs by worth alone). */
  contracts?: ContractConfig;
  /**
   * Overrides on `DEFAULT_USAGE_CONFIG.inSeason` (src/league/usage/config.ts) for in-season depth chart changes: a league
   * with short games or few weeks gives its staffs less film a week, so tests and reports scale the snap thresholds here.
   * Absent: the defaults.
   */
  inSeason?: Partial<UsageConfig['inSeason']>;
  /**
   * One worth in every roster decision, in place of `DEFAULT_USAGE_CONFIG.oneWorth` (src/league/usage/config.ts; `usageConfigOf`,
   * ./world.ts): the switch and its draft cap. Absent: the default (on as shipped since 2026-12-27,
   * docs/decisions/switch_on_2.md). A season snapshot always writes it (store/season_log.ts), so a season made again
   * runs its offseason under the setting it was played with.
   */
  oneWorth?: UsageConfig['oneWorth'];
  /**
   * Older men teach the young ones at their position in the offseason, and may stay on as coaches (./mind/mentor.ts,
   * docs/decisions/passing_it_down.md). Absent: `DEFAULT_MENTOR_CONFIG` (on). A season snapshot
   * states it when it is on; one that does not is played again with it off (store/season_log.ts).
   */
  mentor?: MentorConfig;
  /**
   * The best of those coaches go on to run a side of the ball, then a team, and bring their football along
   * (./mind/coaching.ts, docs/decisions/a_coaching_life.md); it needs `mentor` on. Absent: `DEFAULT_COACHING_CONFIG`
   * (off as shipped). A season snapshot states it when it is on; one that does not is played again with it off.
   */
  coaching?: CoachingConfig;
  /**
   * A man has a say when his deal ends (./mind/stay.ts, docs/decisions/he_has_a_say.md). Absent: `DEFAULT_STAY_CONFIG` (on as
   * shipped). A season snapshot states it; one that does not was played with it off, and is again (store/season_log.ts).
   */
  stay?: StayConfig;
  /** Promises, and what teams are known for (./mind/word.ts, docs/decisions/your_word.md). Absent: `DEFAULT_WORD_CONFIG` (on as shipped); a snapshot states it as it does `stay`. */
  word?: WordConfig;
  /**
   * Rare bodies in every draft class (src/franchise/outliers.ts, docs/decisions/rare_bodies.md). Absent:
   * `DEFAULT_FREAK_CLASS_CONFIG` (on as shipped). A season snapshot states it when it is on, as `stay`.
   */
  freaks?: FreakClassConfig;
  /** Overrides on `DEFAULT_USAGE_CONFIG.traits`: how much the teams practice a league's house rules and changed physics (./trait_practice.ts). */
  traits?: Partial<UsageConfig['traits']>;
  /** Overrides on `DEFAULT_TRIAL` (./learning/trial.ts): the games a new or changed league's teams try it out in, with the new learning system. */
  trial?: Partial<Pick<TrialConfig, 'games' | 'perTeam'>>;
  /**
   * Adjusted overall's measurement (src/league/adjusted): given, every offseason measures the league with these
   * settings. Absent: a league is measured each offseason only once its commissioner has measured it (`measured` in
   * world.ts), with `DEFAULT_ADJUSTED_CONFIG`.
   */
  adjusted?: AdjustedConfig;
  /** The writer who covers the person's team (./writer): absent, `DEFAULT_WRITER_CONFIG` holds (on). He only reports: no game or move reads this. */
  writer?: WriterConfig;
}

export const DEFAULT_LEAGUE_SIM_CONFIG: LeagueSimConfig = {
  // Every league game plays the Next gameplay features (`NEXT_ALL_ON`), as the game screen does by default.
  game: { engine: { clock: { quarterSeconds: 900 }, ...NEXT_ALL_ON }, maxPlays: 1000, success: [0.4, 0.6, 1, 1], weightBinLb: 10, injury: DEFAULT_INJURY_CONFIG, rotation: DEFAULT_ROTATION },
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
  history: { leadersPerStat: 3, matchupShare: 0.01, notableGames: 120, notableTotals: { py: 25000, ry: 6000, cy: 6000, tk: 600, sk: 60, ik: 30 }, tapeSeasons: DEFAULT_TAPE_SEASONS, ledgerSeasons: 3 },
  contracts: DEFAULT_CONTRACT_CONFIG,
};
