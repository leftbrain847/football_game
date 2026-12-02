import type { DeepPartial } from '../math/merge';
import type { LayeredConfig } from './game';

/** Sport-independent result of a play; each sport maps these to its own outcome ids. */
export const CONTEST_KINDS = ['receiverWins', 'defenderWins', 'noContest', 'tipped', 'sack', 'run', 'fumbleLost'] as const;
export type ContestKind = (typeof CONTEST_KINDS)[number];

export interface FieldDimensions {
  /** Sideline to sideline, in yards. */
  widthYds: number;
  /** Goal line to goal line, in yards. */
  lengthYds: number;
  /** Depth of each end zone (or goal area), in yards. */
  endZoneYds: number;
  /** Each row of hash marks is this far from the middle of the field, in yards; the ball is always spotted between them. */
  hashFromCenterYds: number;
}

export interface LineOfScrimmageRules {
  /** Offense must stay behind the LOS before the snap. */
  offenseConfinedPresnap: boolean;
  /** Defense must stay past the LOS before the snap. */
  defenseConfinedPresnap: boolean;
  /** After the snap, an offense disk that crosses the LOS cannot go back behind it. */
  oneWayAfterSnap: boolean;
}

export interface OutcomeDef {
  id: string;
  label: string;
}

export interface OutcomeMapping {
  /** Outcome id for each contest kind. */
  byKind: Record<ContestKind, string>;
  /** Outcome id replacing `byKind.receiverWins` when the catch is in the scoring zone. */
  receiverWinsInGoal: string;
}

export const CONVERSION_MODES = ['tiered', 'single'] as const;
export type ConversionMode = (typeof CONVERSION_MODES)[number];

export interface ConversionOption {
  points: number;
  yardsToGoal: number;
}

export interface ConversionRules {
  mode: ConversionMode;
  /** Options offered in `tiered` mode (XFL-style). */
  tiered: ConversionOption[];
  /** The single option offered in `single` mode. */
  single: ConversionOption;
}

export interface SeriesRules {
  downsPerSeries: number;
  yardsForFirstDown: number;
  /** Where a drive starts, in yards to the goal. */
  startYardsToGoal: number;
  /** After a score the other team starts here (no kicking game yet: a touchback), in yards to the goal. */
  kickoffYardsToGoal: number;
  /** A turnover in the end zone it was heading for: the new offense starts here, in yards to the goal. */
  touchbackYardsToGoal: number;
  /** Points for the defense when the ball carrier is downed in his own end zone. */
  safetyPoints: number;
}

export interface SportConfig {
  id: string;
  label: string;
  field: FieldDimensions;
  los: LineOfScrimmageRules;
  outcomes: OutcomeDef[];
  outcomeMapping: OutcomeMapping;
  /** Points per outcome id (outcomes not listed score 0). */
  scoring: Record<string, number>;
  conversion: ConversionRules;
  series: SeriesRules;
  /** Sport-specific overrides applied on top of the global config. */
  overrides: DeepPartial<LayeredConfig>;
}
