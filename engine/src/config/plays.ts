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
    { id: 'counter', label: 'Counter', type: 'run', runId: 'counter', side: 'weak' },
    { id: 'draw', label: 'Draw', type: 'run', runId: 'draw', side: 'strong' },
    { id: 'slants', label: 'Slants', type: 'pass', routes: { X: 'slant', Z: 'slant', H: 'slant', Y: 'curl', RB: 'flat' }, qbSlideId: 'drop', fake: null },
    { id: 'fourVerticals', label: 'Four verticals', type: 'pass', routes: { X: 'go', Z: 'go', H: 'seam', Y: 'seam', RB: 'flat' }, qbSlideId: 'drop', fake: null },
    { id: 'mesh', label: 'Mesh', type: 'pass', routes: { X: 'dig', Z: 'corner', H: 'drag', Y: 'meshDrag', RB: 'wheel' }, qbSlideId: 'drop', fake: null },
    { id: 'smash', label: 'Smash', type: 'pass', routes: { X: 'hitch', Z: 'hitch', H: 'corner', Y: 'corner', RB: 'flat' }, qbSlideId: 'drop', fake: null },
    { id: 'paBoot', label: 'Play-action boot', type: 'pass', routes: { X: 'comeback', Z: 'post', H: 'deepOut', Y: 'drag' }, qbSlideId: 'bootWeak', fake: { runId: 'outsideZone' } },
  ],
};

/** The offense's AI coordinator (for computer-run possessions): run or pass by distance, then a play of that type. */
export interface OffenseCallerConfig {
  /** Chance of a run by distance band (see `DefenseCallerConfig.shortYardageYds` / `longYardageYds`). */
  runChance: Record<'short' | 'medium' | 'long', number>;
}

export const DEFAULT_OFFENSE_CALLER: OffenseCallerConfig = { runChance: { short: 0.65, medium: 0.45, long: 0.2 } };

export const DEFAULT_DEFENSE_CALLER: DefenseCallerConfig = {
  packageByReceivers: ['base43', 'base43', 'base43', 'nickel', 'dime'],
  shortYardageYds: 2,
  shortYardagePackage: 'base43',
  longYardageYds: 8,
  coverage: {
    short: { zone: 0.15, cover3: 0.15, man: 0.5, hybrid: 0.2, cover1: 0, quarters: 0 },
    medium: { zone: 0.2, cover3: 0.3, man: 0.3, hybrid: 0.2, cover1: 0, quarters: 0 },
    long: { zone: 0.25, cover3: 0.4, man: 0.15, hybrid: 0.2, cover1: 0, quarters: 0 },
  },
  blitzChance: { short: 0.35, medium: 0.25, long: 0.15 },
  blitzers: 1,
};
