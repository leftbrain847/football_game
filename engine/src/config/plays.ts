import type { CoverageType } from './defense';

export const RECEIVER_SLOTS = ['X', 'Z', 'Y', 'H', 'RB'] as const;
/**
 * Where a receiver lines up, so a play can name routes without knowing ids:
 * `X` the widest on the left, `Z` the widest on the right, `Y` the tight end,
 * `H` any other wide receiver (the slot), `RB` the back.
 */
export type ReceiverSlot = (typeof RECEIVER_SLOTS)[number];

/** A called pass: a route per slot (slots not listed stay in to block or settle), a QB drop, an optional run fake. */
export interface PassPlayDef {
  id: string;
  label: string;
  type: 'pass';
  routes: Partial<Record<ReceiverSlot, string>>;
  /** QB drop or boot from `qbSlides` (`null` = the library default); `bootWeak` / `bootStrong` boot away from / toward the strong side. */
  qbSlideId: string | null;
  /** Play action: the back runs this run's path without the ball, and linebackers bite on it. */
  fake: { runId: string } | null;
  /** How far downfield the concept attacks: the AI caller leans on it by down and distance (`offenseCaller.depthWeights`; absent = medium). */
  depth?: 'short' | 'medium' | 'deep';
  /** The QB's progression, first read first (see `qb.reads.progression`); slots not listed come after, in the order their routes open. */
  reads?: ReceiverSlot[];
  /** Routes by receiver id (`o1`…, the formation's receiver order), ahead of `routes`: a designed play gives each man his own route, even two in one slot. */
  routesById?: Record<string, string | null>;
}

/** A called run from `run.plays`, to the strong side (where the tight end is) or the weak side. */
export interface RunCallDef {
  id: string;
  label: string;
  type: 'run';
  runId: string;
  side: 'strong' | 'weak';
}

export type PlayDef = PassPlayDef | RunCallDef;

/** The offense's book: what `{ type: 'callPlay' }` can call. */
export interface PlaysConfig {
  entries: PlayDef[];
  /** Play action: linebackers step toward the line for this long after the snap before they read pass, in ms (shrinks with awareness). */
  biteMs: number;
}

/** The defense's call for one play: a layer of overrides on `formation` and `defense`. */
export interface DefenseCall {
  packageId: string;
  coverage: CoverageType;
  blitzers: number;
}

/**
 * The defensive coordinator: picks package, coverage and pressure from the
 * offense's personnel and the down and distance (weighted, seeded).
 */
export interface DefenseCallerConfig {
  /** Package by how many wide receivers the offense has on the field (the last entry covers any more). */
  packageByReceivers: string[];
  /** Short yardage (to go ≤ this, yards): the base package, whatever the personnel. */
  shortYardageYds: number;
  shortYardagePackage: string;
  /** Long yardage starts at this many yards to go. */
  longYardageYds: number;
  /** Coverage weights by distance band. */
  coverage: Record<'short' | 'medium' | 'long', Record<CoverageType, number>>;
  /** Chance of a blitz by distance band, and how many linebackers come. */
  blitzChance: Record<'short' | 'medium' | 'long', number>;
  blitzers: number;
}

export const DEFAULT_PLAYS: PlaysConfig = {
  biteMs: 600,
  entries: [
    { id: 'insideZone', label: 'Inside zone', type: 'run', runId: 'insideZone', side: 'strong' },
    { id: 'outsideZone', label: 'Outside zone', type: 'run', runId: 'outsideZone', side: 'strong' },
    { id: 'power', label: 'Power', type: 'run', runId: 'power', side: 'strong' },
    { id: 'sweep', label: 'Sweep', type: 'run', runId: 'sweep', side: 'strong' },
    { id: 'toss', label: 'Toss', type: 'run', runId: 'toss', side: 'strong' },
    { id: 'counter', label: 'Counter', type: 'run', runId: 'counter', side: 'weak' },
    { id: 'draw', label: 'Draw', type: 'run', runId: 'draw', side: 'strong' },
    { id: 'slants', depth: 'short', label: 'Slants', type: 'pass', routes: { X: 'slant', Z: 'slant', H: 'slant', Y: 'curl', RB: 'flat' }, qbSlideId: 'drop', fake: null, reads: ['Z', 'H', 'X', 'Y', 'RB'] },
    { id: 'fourVerticals', depth: 'deep', label: 'Four verticals', type: 'pass', routes: { X: 'go', Z: 'go', H: 'seam', Y: 'seam', RB: 'flat' }, qbSlideId: 'drop', fake: null, reads: ['H', 'Y', 'Z', 'X', 'RB'] },
    { id: 'mesh', depth: 'medium', label: 'Mesh', type: 'pass', routes: { X: 'dig', Z: 'corner', H: 'drag', Y: 'meshDrag', RB: 'wheel' }, qbSlideId: 'drop', fake: null, reads: ['Z', 'H', 'Y', 'X', 'RB'] },
    { id: 'smash', depth: 'medium', label: 'Smash', type: 'pass', routes: { X: 'hitch', Z: 'hitch', H: 'corner', Y: 'corner', RB: 'flat' }, qbSlideId: 'drop', fake: null, reads: ['H', 'Z', 'RB', 'Y', 'X'] },
    { id: 'paBoot', depth: 'deep', label: 'Play-action boot', type: 'pass', routes: { X: 'comeback', Z: 'post', H: 'deepOut', Y: 'drag' }, qbSlideId: 'bootWeak', fake: { runId: 'outsideZone' }, reads: ['H', 'Y', 'X', 'Z', 'RB'] },
    { id: 'stick', depth: 'short', label: 'Stick', type: 'pass', routes: { X: 'slant', Z: 'go', H: 'flat', Y: 'hitch', RB: 'in' }, qbSlideId: 'drop', fake: null, reads: ['Y', 'H', 'X', 'RB', 'Z'] },
    { id: 'curlFlat', depth: 'short', label: 'Curl-flat', type: 'pass', routes: { X: 'curl', Z: 'curl', H: 'out', Y: 'in', RB: 'flat' }, qbSlideId: 'drop', fake: null, reads: ['Z', 'H', 'X', 'Y', 'RB'] },
    { id: 'drive', depth: 'medium', label: 'Drive', type: 'pass', routes: { X: 'go', Z: 'dig', H: 'drag', Y: 'seam', RB: 'flat' }, qbSlideId: 'drop', fake: null, reads: ['H', 'Z', 'RB', 'Y', 'X'] },
  ],
};

/** The offense's AI coordinator (for computer-run possessions): run or pass by distance, then a play of that type. */
export interface OffenseCallerConfig {
  /** Chance of a run by distance band (see `DefenseCallerConfig.shortYardageYds` / `longYardageYds`). */
  runChance: Record<'short' | 'medium' | 'long', number>;
  /** Pass plays: pick weight by distance band and the play's `depth` (a coordinator takes his shots on long yardage, stays short on short yardage). */
  depthWeights: Record<'short' | 'medium' | 'long', Record<'short' | 'medium' | 'deep', number>>;
}

export const DEFAULT_OFFENSE_CALLER: OffenseCallerConfig = {
  // Medium yardage leans run a little more (pros run on about 42% of snaps).
  runChance: { short: 0.7, medium: 0.6, long: 0.3 },
  depthWeights: {
    short: { short: 2, medium: 1, deep: 0.4 },
    medium: { short: 1.2, medium: 1.2, deep: 0.6 },
    long: { short: 0.8, medium: 1.3, deep: 1 },
  },
};

export const DEFAULT_DEFENSE_CALLER: DefenseCallerConfig = {
  packageByReceivers: ['base43', 'base43', 'base43', 'nickel', 'dime'],
  shortYardageYds: 2,
  shortYardagePackage: 'base43',
  longYardageYds: 8,
  coverage: {
    short: { zone: 0.12, cover3: 0.12, man: 0.4, hybrid: 0.15, cover1: 0.05, quarters: 0, sink: 0.03, trap: 0.05, runBlitz: 0.2, tampa: 0, poach: 0 },
    medium: { zone: 0.15, cover3: 0.25, man: 0.25, hybrid: 0.15, cover1: 0.05, quarters: 0.03, sink: 0.07, trap: 0.05, runBlitz: 0.07, tampa: 0.04, poach: 0.02 },
    long: { zone: 0.2, cover3: 0.3, man: 0.1, hybrid: 0.15, cover1: 0.03, quarters: 0.07, sink: 0.12, trap: 0.03, runBlitz: 0.02, tampa: 0.08, poach: 0.04 },
  },
  blitzChance: { short: 0.35, medium: 0.25, long: 0.15 },
  blitzers: 1,
};
