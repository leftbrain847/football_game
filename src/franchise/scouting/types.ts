/**
 * Scouting shapes. All plain JSON. A prospect's `truth` is hidden: screens show only `Knowledge`, folded from reports.
 * Scouts keep their accuracy and biases under `hidden` for the same reason.
 */
import type { Ratings } from '../../../engine/src';
import type { Region } from '../../teams/names';
import type { DevCurveId, PersonalityKey, TraitId } from '../config';
import type { Position } from '../positions';
import type { Handedness } from '../types';
import type { BiasId, FacetKey, FlagId, MethodId, PositionGroup, SchoolTier, StoryKind } from './config';

export interface School {
  id: string;
  name: string;
  region: Region;
  tier: SchoolTier;
}

/** Exact testing numbers. */
export interface Measurables {
  heightIn: number;
  weightLb: number;
  /** Seconds. */
  forty: number;
  shuttle: number;
  /** Inches. */
  vertical: number;
  broad: number;
  /** Reps. */
  bench: number;
}

/** A line of his background, public from day one (or, for in-season news, from `week`). */
export interface StoryEvent {
  kind: StoryKind | NewsKind;
  text: string;
  /** Scouting week it became public (0 = before the year). */
  week: number;
}

/** News that can break during the scouting year (the season loop draws these). */
export type NewsKind = 'injured' | 'big_game' | 'slump' | 'suspended' | 'returns_to_school' | 'testing_star' | 'testing_flop';

export interface ProspectTruth {
  ratings: Ratings;
  potential: number;
  devCurve: DevCurveId;
  personality: Record<PersonalityKey, number>;
  traits: TraitId[];
  /** 0–100: how likely he is to break down. */
  injuryRisk: number;
  flags: FlagId[];
  measurables: Measurables;
  handedness: Handedness;
}

/** A season's numbers: labels and values, shown as a stat line (`STAT_LABELS`). */
export type StatLine = Record<string, number>;

export interface Prospect {
  /** `d<year>_<nnn>`. */
  id: string;
  /** Draft year. */
  year: number;
  firstName: string;
  lastName: string;
  position: Position;
  /** The position he played before switching (`null` if he never switched). */
  formerPosition: Position | null;
  schoolId: string;
  birthYear: number;
  /** Years in school (3 = junior, 4 = senior, 5 = fifth-year). */
  seasons: number;
  /** What his program lists: exaggerated. */
  listed: { heightIn: number; weightLb: number };
  stats: StatLine;
  story: StoryEvent[];
  /** Flags the media whisper about; some are false. */
  rumors: FlagId[];
  /** What the stats say about each skill (truth + school inflation + noise): the public's one look. */
  publicSignal: Partial<Record<FacetKey, number>>;
  /** Invited to the league testing event / the all-star game. Skips the drills at testing (still interviewed). */
  testingInvite: boolean;
  allstarInvite: boolean;
  skipsDrills: boolean;
  /** Left the class (went back to school): can't be drafted. */
  withdrawn: boolean;
  truth: ProspectTruth;
}

export interface ScoutBias { kind: BiasId; strength: number }

export interface Scout {
  id: string;
  firstName: string;
  lastName: string;
  homeRegion: Region;
  /** Listed skill 1–5 (what his résumé says, and true). */
  regionSkill: Record<Region, number>;
  groupSkill: Record<PositionGroup, number>;
  /** Budget points a year. */
  salary: number;
  /** Years scouting. */
  experience: number;
  /** Never shown: learned through report cards. */
  hidden: { accuracy: number; biases: ScoutBias[] };
}

/** One observation of one prospect. Knowledge is folded from these. */
export interface Report {
  id: string;
  prospectId: string;
  /** `null` for events that report on their own (the testing event). */
  scoutId: string | null;
  method: MethodId;
  year: number;
  week: number;
  /** What he saw, per facet (rating points). */
  obs: Partial<Record<FacetKey, number>>;
  /** How much the report is trusted, per facet (one sd, from the method and his listed skill, never his hidden accuracy). */
  sd: Partial<Record<FacetKey, number>>;
  /** Exact measurables, when measured. */
  measured: Measurables | null;
  /** True flags found, and rumours shown false. */
  flagsFound: FlagId[];
  rumorsCleared: FlagId[];
  /** One line in the scout's words. */
  note: string;
}

export interface Estimate { mean: number; sd: number }

/** What you know about a prospect. */
export interface Knowledge {
  facets: Record<FacetKey, Estimate>;
  measured: Measurables | null;
  flagsKnown: FlagId[];
  rumorsOpen: FlagId[];
  rumorsCleared: FlagId[];
  /** Reports folded in, by method. */
  looks: Partial<Record<MethodId, number>>;
}
