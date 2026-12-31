/**
 * What the explorer reads, and the seams other franchise work plugs into:
 *
 * - `knowledge` (scouting): what the user knows of a player's ratings, potential and personality, as ranges. With no
 *   provider every rating and the potential are known exactly and personality is hidden (franchise-design.md:
 *   personality is hidden until scouted). A pool prospect's development curve and traits are hidden unless his Known carries them (docs/scouting-design.md); no provider shows the truth. Every column, formula, fit and lookalike uses the known value (the middle
 *   of the range), never the truth, so hidden ratings can't leak through a sort.
 * - `fit` (depth-fit): how well a player suits a position, on the fit model's scale (75 = a league-average starter
 *   there), from the ratings the user knows. The default is the fit model's overall (`modelFit`); a caller with
 *   position reps passes its own.
 * - `stats` (season sim): season and career numbers per player, with the columns they fill.
 */
import type { Ratings, RatingKey } from '../../../engine/src';
import type { DevCurveId, PersonalityKey, TraitId } from '../config';
import { POSITIONS, type Position } from '../positions';
import { DEFAULT_FIT_CONFIG, effectiveRatings, weightedAt, type PositionReps } from '../fit';
import { baselineRatings } from '../ratings';
import type { FranchiseState, Player, PlayerId, TeamId } from '../types';

/** A known range: `lo === hi` when it is known exactly. */
export interface Estimate { lo: number; hi: number }

/** What scouting has revealed of one player. Missing keys are known exactly; `null` = everything known. */
export interface Known {
  ratings?: Partial<Record<RatingKey, Estimate>>;
  potential?: Estimate;
  /** His overall as known, when the knowledge has its own estimate (absent: from the known ratings). */
  overall?: Estimate;
  personality?: Partial<Record<PersonalityKey, Estimate>>;
  /** His development curve and traits, once scouted. Absent = blank in the table (for a pool prospect, unlike personality, which is also hidden without a provider). */
  devCurve?: DevCurveId;
  traits?: TraitId[];
}

export type KnowledgeProvider = (p: Player) => Known | null;
/** Fit 0–100 of a player at a position, from the ratings the user knows, with snaps played there (familiarity). */
export type FitProvider = (p: Player, pos: Position, known: Ratings, reps?: PositionReps) => number;

export interface StatColumn {
  id: string;
  label: string;
  short: string;
  group: 'season' | 'career' | 'moves';
  /** Whether a bigger number is better (interceptions thrown: no). */
  better: 'high' | 'low';
  /** Decimal places shown. */
  decimals: number;
}

export interface StatsProvider {
  columns: readonly StatColumn[];
  get: (id: PlayerId) => Readonly<Record<string, number>> | undefined;
}

export interface ExploreSource {
  players: readonly Player[];
  /** The season year (ages are `year − birthYear`). */
  year: number;
  /** Team of a player, `null` for a free agent. */
  teamOf: (id: PlayerId) => TeamId | null;
  /** How a team is shown in the table (its abbreviation). */
  teamLabel: (id: TeamId) => string;
  userTeamId: TeamId | null;
  /** What a man on no team is called where he isn't a free agent (the draft room's pool). */
  noTeam?: string;
  /** A man never drafted has no round yet: blank, not "UDFA" (a rookie class before its draft). */
  noRound?: boolean;
  knowledge?: KnowledgeProvider;
  fit?: FitProvider;
  stats?: StatsProvider;
  /** Labels nothing in the game acts on yet: left out of the Traits column. */
  idleTraits?: ReadonlySet<TraitId>;
}

/**
 * The fit model's overall at `pos` from the ratings he's known to have (body and familiarity included, no reps).
 * The same number as `fitAt(...).overall`, without building the explanation (a whole league × every position).
 */
export const modelFit: FitProvider = (p, pos, known, reps) => {
  // overallAt(pos, r) with the average starter's weighted score computed once per position instead of every call
  // (a test checks it equals fitAt(...).overall across a whole league).
  const o = DEFAULT_FIT_CONFIG.overall, r = effectiveRatings({ ...p, ratings: known }, pos, reps ? { reps } : {}).ratings;
  let base = BASE_WEIGHTED.get(pos);
  if (base === undefined) BASE_WEIGHTED.set(pos, (base = weightedAt(pos, baselineRatings(pos))));
  return Math.round(Math.min(o.max, Math.max(0, o.average + (weightedAt(pos, r) - base) * o.spread)));
};
const BASE_WEIGHTED = new Map<Position, number>();

/** Reps that make a position fully learned (familiarity 1): "once he learns it". */
export const learnedReps = (pos: Position): PositionReps => ({ [pos]: DEFAULT_FIT_CONFIG.familiarity.repsToLearn });

/** Every franchise position, for fit columns. */
export const FIT_POSITIONS: readonly Position[] = POSITIONS;

/** An explorer source over a franchise: every player, with the team each is on (one pass over the rosters). */
export function sourceFromFranchise(state: FranchiseState, extra: Pick<ExploreSource, 'knowledge' | 'fit' | 'stats' | 'idleTraits' | 'noTeam' | 'noRound'> = {}): ExploreSource {
  const team = new Map<PlayerId, TeamId>();
  for (const r of Object.values(state.rosters)) for (const list of [r.active, r.practice, r.reserve]) for (const id of list) team.set(id, r.teamId);
  const abbr = new Map(state.league.teams.map((t) => [t.id, t.abbreviation] as const));
  const players = Object.keys(state.players).sort().map((id) => state.players[id]!);
  return {
    players, year: state.clock.year, userTeamId: state.userTeamId,
    teamOf: (id) => team.get(id) ?? null, teamLabel: (id) => abbr.get(id) ?? id, ...extra,
  };
}
