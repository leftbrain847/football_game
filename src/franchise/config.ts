/**
 * Franchise settings: every tunable here, each with its documented default. Generators (fr-gen), the season sim and
 * scouting read these; nothing in src/franchise hard-codes a count.
 */
import type { Position } from './positions';

export interface RosterConfig {
  /** Players on the active roster at most. */
  activeMax: number;
  /** Players on the practice squad at most. */
  practiceMax: number;
  /** Players dressed on game day (reserved for the season sim). */
  gameDayActives: number;
  /** Fewest players per position before the roster check warns (a warning, never an error). */
  positionMins: Partial<Record<Position, number>>;
}

export const DEFAULT_ROSTER_CONFIG: RosterConfig = {
  activeMax: 53,
  practiceMax: 16,
  gameDayActives: 48,
  positionMins: { QB: 2, RB: 2, WR: 4, TE: 2, OT: 3, OG: 3, C: 1, DE: 3, DT: 3, LB: 4, CB: 4, S: 3, K: 1, P: 1 },
};

/** The parts of the franchise year, in order. After the last, the year turns over and play starts again. */
export const PHASES = ['preseason', 'regular_season', 'postseason', 'offseason', 'draft', 'free_agency'] as const;
export type Phase = (typeof PHASES)[number];

export interface CalendarConfig {
  /** Weeks of preseason games. */
  preseasonWeeks: number;
  /** Weeks of the regular season (bye weeks included). */
  regularSeasonWeeks: number;
  /** Rounds of the postseason. */
  postseasonRounds: number;
}

export const DEFAULT_CALENDAR: CalendarConfig = { preseasonWeeks: 3, regularSeasonWeeks: 18, postseasonRounds: 4 };

export interface AgeConfig {
  /** Youngest a player can be (entering the league). */
  min: number;
  /** Oldest a player can be before he must retire. */
  max: number;
  /** Age when a player first enters the league, typically (experience = age − this, at the least 0). */
  rookie: number;
}

export const DEFAULT_AGES: AgeConfig = { min: 20, max: 45, rookie: 22 };

/**
 * How a player develops: grows toward his potential until `peakAge`, holds, then declines from `declineAge`.
 * `perYear` values are rating points a season (the season sim applies them; fr-model only names the curves).
 */
export interface DevCurve {
  label: string;
  peakAge: number;
  declineAge: number;
  growthPerYear: number;
  declinePerYear: number;
}

export const DEV_CURVES = {
  early: { label: 'Early bloomer', peakAge: 24, declineAge: 28, growthPerYear: 5, declinePerYear: 3 },
  standard: { label: 'Standard', peakAge: 26, declineAge: 30, growthPerYear: 3.5, declinePerYear: 3 },
  late: { label: 'Late bloomer', peakAge: 28, declineAge: 32, growthPerYear: 2.5, declinePerYear: 2.5 },
  lasting: { label: 'Built to last', peakAge: 27, declineAge: 34, growthPerYear: 3, declinePerYear: 2 },
} as const satisfies Record<string, DevCurve>;
export type DevCurveId = keyof typeof DEV_CURVES;
export const DEV_CURVE_IDS = Object.keys(DEV_CURVES) as DevCurveId[];

/** Years added to a curve's peak and decline ages by position (passers and kickers last longer, backs less). */
export const POSITION_AGE_SHIFT: Partial<Record<Position, number>> = { QB: 4, K: 6, P: 6, OT: 1, C: 1, RB: -2 };

/**
 * Personality: 0–100 each, hidden at first (scouting reveals it). Effects are reserved for later PRs:
 * work ethic (development speed), composure (late and close), leadership (teammates), loyalty (re-signing),
 * ambition (wants a contender, or money).
 */
export const PERSONALITY_KEYS = ['workEthic', 'composure', 'leadership', 'loyalty', 'ambition'] as const;
export type PersonalityKey = (typeof PERSONALITY_KEYS)[number];

/** Traits: tags a player may carry. Effects are reserved; the label and blurb are what a screen shows. */
export const TRAITS = {
  iron_man: { label: 'Iron man', blurb: 'Rarely misses a game.' },
  brittle: { label: 'Brittle', blurb: 'Gets hurt more often than most.' },
  film_room: { label: 'Film room', blurb: 'Studies opponents; reads plays early.' },
  big_stage: { label: 'Big stage', blurb: 'Raises his game when it matters most.' },
  streaky: { label: 'Streaky', blurb: 'Runs hot and cold.' },
  mentor: { label: 'Mentor', blurb: 'Young players at his position develop faster.' },
  showman: { label: 'Showman', blurb: 'Loves the spotlight; fans love him back.' },
  quiet_pro: { label: 'Quiet pro', blurb: 'Low maintenance, high reliability.' },
} as const;
export type TraitId = keyof typeof TRAITS;
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

export interface FranchiseConfig {
  roster: RosterConfig;
  calendar: CalendarConfig;
  ages: AgeConfig;
  /** Body limits every player is clamped to, in inches and pounds. */
  heightIn: { min: number; max: number };
  weightLb: { min: number; max: number };
}

/**
 * The widest a player's numbers may be in a league whose sandbox (`extra.sandbox`, `src/league/sandbox`) has been
 * used: what its tripled extremes allow (a test holds the sandbox's limits inside these). Outside such a league the
 * standard ranges hold.
 */
export const SANDBOX_PLAYER_BOUNDS = { rating: [-50, 250], heightIn: [6, 200], weightLb: [20, 2000] } as const;

export const DEFAULT_FRANCHISE_CONFIG: FranchiseConfig = {
  roster: DEFAULT_ROSTER_CONFIG,
  calendar: DEFAULT_CALENDAR,
  ages: DEFAULT_AGES,
  heightIn: { min: 64, max: 84 },
  weightLb: { min: 150, max: 380 },
};
