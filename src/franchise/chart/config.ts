/**
 * Depth chart rules, as config: slots, personnel packages, which package a situation calls for, rotation, fatigue,
 * unit ratings and validation thresholds. Every default is documented here; logic lives in chart.ts and rules.ts.
 *
 * A slot is one spot on the field (the X receiver, the left tackle, the nickel back, the holder). Each slot is
 * judged as one franchise position (`position`) through the fit model, so any player can be put anywhere and his
 * fit says how well he'd do; `weights` replaces that position's overall weights for slots that ask something else
 * of a player (returners, the holder, the long snapper).
 */
import type { DepthSlot } from '../depth';
import type { FitKey } from '../fit';
import type { Position, Side } from '../positions';

/**
 * Slots the franchise depth chart (fr-model) doesn't have: the dime back, and three no game ever read (the holder, the
 * long snapper, the second kick returner). Those three are in no package since 2026-12-30, so no chart shows or fills
 * them; they stay named here only so a file with a list or a pin at one still opens.
 */
export const EXTRA_SLOTS = ['DB', 'HLD', 'LS', 'KR2'] as const;
export type ExtraSlot = (typeof EXTRA_SLOTS)[number];
export type ChartSlot = DepthSlot | ExtraSlot;

export interface ChartSlotSpec {
  label: string;
  /** Two or three letters for the field diagram. */
  short: string;
  side: Side;
  /** The position his fit is judged at. */
  position: Position;
  /** Overall weights for this slot instead of the position's (returners, holder, snapper). */
  weights?: Partial<Record<FitKey, number>>;
  /** Offense: lines up on the line of scrimmage (formation legality). */
  onLine?: boolean;
}

const RETURNER: Partial<Record<FitKey, number>> = { speed: 2, burst: 2, elusiveness: 2, vision: 1, ballSecurity: 1.5 };

export const CHART_SLOTS: Record<ChartSlot, ChartSlotSpec> = {
  QB: { label: 'Quarterback', short: 'QB', side: 'offense', position: 'QB' },
  RB: { label: 'Running back', short: 'RB', side: 'offense', position: 'RB' },
  RB2: { label: 'Second back', short: 'FB', side: 'offense', position: 'RB' },
  X: { label: 'Split end (X)', short: 'X', side: 'offense', position: 'WR', onLine: true },
  Z: { label: 'Flanker (Z)', short: 'Z', side: 'offense', position: 'WR' },
  H: { label: 'Slot (H)', short: 'H', side: 'offense', position: 'WR' },
  Y: { label: 'Tight end (Y)', short: 'Y', side: 'offense', position: 'TE', onLine: true },
  Y2: { label: 'Second tight end', short: 'Y2', side: 'offense', position: 'TE', onLine: true },
  LT: { label: 'Left tackle', short: 'LT', side: 'offense', position: 'OT', onLine: true },
  LG: { label: 'Left guard', short: 'LG', side: 'offense', position: 'OG', onLine: true },
  C: { label: 'Center', short: 'C', side: 'offense', position: 'C', onLine: true },
  RG: { label: 'Right guard', short: 'RG', side: 'offense', position: 'OG', onLine: true },
  RT: { label: 'Right tackle', short: 'RT', side: 'offense', position: 'OT', onLine: true },
  LE: { label: 'Left end', short: 'LE', side: 'defense', position: 'DE' },
  LDT: { label: 'Left tackle (D)', short: 'DT', side: 'defense', position: 'DT' },
  RDT: { label: 'Right tackle (D)', short: 'DT', side: 'defense', position: 'DT' },
  RE: { label: 'Right end', short: 'RE', side: 'defense', position: 'DE' },
  WLB: { label: 'Weak-side linebacker', short: 'W', side: 'defense', position: 'LB' },
  MLB: { label: 'Middle linebacker', short: 'M', side: 'defense', position: 'LB' },
  SLB: { label: 'Strong-side linebacker', short: 'S', side: 'defense', position: 'LB' },
  CB1: { label: 'Corner 1', short: 'CB', side: 'defense', position: 'CB' },
  CB2: { label: 'Corner 2', short: 'CB', side: 'defense', position: 'CB' },
  NB: { label: 'Nickel back', short: 'NB', side: 'defense', position: 'CB' },
  DB: { label: 'Dime back', short: 'DB', side: 'defense', position: 'CB' },
  FS: { label: 'Free safety', short: 'FS', side: 'defense', position: 'S' },
  SS: { label: 'Strong safety', short: 'SS', side: 'defense', position: 'S' },
  K: { label: 'Kicker', short: 'K', side: 'special', position: 'K' },
  P: { label: 'Punter', short: 'P', side: 'special', position: 'P' },
  HLD: { label: 'Holder', short: 'H', side: 'special', position: 'QB', weights: { hands: 2, awareness: 1 } },
  LS: { label: 'Long snapper', short: 'LS', side: 'special', position: 'C', weights: { awareness: 2, passBlock: 1 } },
  KR: { label: 'Kick returner', short: 'KR', side: 'special', position: 'RB', weights: RETURNER },
  KR2: { label: 'Second kick returner', short: 'KR', side: 'special', position: 'RB', weights: RETURNER },
  PR: { label: 'Punt returner', short: 'PR', side: 'special', position: 'WR', weights: { ...RETURNER, hands: 1.5 } },
};
export const CHART_SLOT_IDS = Object.keys(CHART_SLOTS) as ChartSlot[];

/** A role, not a position (returner, holder, snapper): judged by its own weights, never "out of position". */
export const isRoleSlot = (slot: ChartSlot): boolean => !!CHART_SLOTS[slot].weights;

export const PACKAGE_IDS = ['off_base', 'off_2min', 'off_short', 'off_goal', 'def_base', 'def_nickel', 'def_dime', 'def_goal', 'st_fg', 'st_punt', 'st_kr', 'st_pr'] as const;
export type PackageId = (typeof PACKAGE_IDS)[number];

export interface PackageSpec {
  label: string;
  /** Tab label on a phone. */
  short: string;
  side: Side;
  /** Slots on the field, in fill priority (the first is filled first by auto-fill). */
  slots: readonly ChartSlot[];
  /** Defense: the engine's personnel package this one plays (`FormationConfig.defensePackages`). */
  engine?: string;
}

const OL = ['LT', 'RT', 'LG', 'RG', 'C'] as const;
const DL = ['LE', 'RE', 'LDT', 'RDT'] as const;

/** Personnel packages. Offense counts read RB-TE (11 = one back, one tight end). */
export const PACKAGES: Record<PackageId, PackageSpec> = {
  off_base: { label: 'Base (11)', short: 'Base', side: 'offense', slots: ['QB', 'RB', 'X', 'Z', 'Y', ...OL, 'H'] },
  off_2min: { label: '2-minute (11)', short: '2-min', side: 'offense', slots: ['QB', 'X', 'Z', 'H', 'RB', 'Y', ...OL] },
  off_short: { label: 'Short yardage (12)', short: 'Short', side: 'offense', slots: ['QB', 'RB', 'Y', 'Y2', 'X', 'Z', ...OL] },
  off_goal: { label: 'Goal line (22)', short: 'Goal', side: 'offense', slots: ['QB', 'RB', 'RB2', 'Y', 'Y2', 'X', ...OL] },
  def_base: { label: 'Base 4-3', short: 'Base', side: 'defense', engine: 'base43', slots: [...DL, 'MLB', 'WLB', 'SLB', 'CB1', 'CB2', 'FS', 'SS'] },
  def_nickel: { label: 'Nickel', short: 'Nickel', side: 'defense', engine: 'nickel', slots: [...DL, 'MLB', 'WLB', 'CB1', 'CB2', 'FS', 'SS', 'NB'] },
  def_dime: { label: 'Dime', short: 'Dime', side: 'defense', engine: 'dime', slots: [...DL, 'MLB', 'CB1', 'CB2', 'FS', 'SS', 'NB', 'DB'] },
  def_goal: { label: 'Goal line D', short: 'Goal D', side: 'defense', engine: 'base43', slots: [...DL, 'MLB', 'WLB', 'SLB', 'SS', 'CB1', 'CB2', 'FS'] },
  st_fg: { label: 'Field goal', short: 'FG', side: 'special', slots: ['K'] },
  st_punt: { label: 'Punt', short: 'Punt', side: 'special', slots: ['P'] },
  st_kr: { label: 'Kick return', short: 'KR', side: 'special', slots: ['KR'] },
  st_pr: { label: 'Punt return', short: 'PR', side: 'special', slots: ['PR'] },
};

/** The fr-model depth chart (`state.depthCharts`) mirrors these packages, first listed wins per slot. */
export const MIRROR_ORDER: readonly PackageId[] = ['off_base', 'off_goal', 'def_base', 'def_nickel', 'st_fg', 'st_punt', 'st_kr', 'st_pr'];

/** When each situational package comes on. */
export interface SituationConfig {
  /** Goal line (offense and defense) inside this many yards (3). */
  goalLineYds: number;
  /** Short yardage at this distance or less (2) … */
  shortYardageDistance: number;
  /** … on these downs (3rd and 4th). */
  shortYardageDowns: readonly number[];
  /** 2-minute offense with this many seconds or fewer left in the half (120), when the clock is known. */
  twoMinuteSeconds: number;
}

/** Rotation and fatigue: how snaps are shared in a slot, and the hook for tiring players. */
export interface RotationConfig {
  /** Default snap shares down a slot's list (starter first; missing slots: everything to the starter). */
  shares: Partial<Record<ChartSlot, readonly number[]>>;
  /** Fatigue gained per snap played (0–1 scale), by position; missing positions use `perSnap` (0.03). */
  perSnap: number;
  perSnapByPosition: Partial<Record<Position, number>>;
  /** Fatigue lost per snap on the bench (0.05). */
  recoverPerSnap: number;
  /** A player this tired sits until he's below it (0.6). */
  subAt: number;
}

export interface UnitSpec {
  label: string;
  /** The package the unit is judged in. */
  package: PackageId;
  /** Slot weights (the unit rating is the weighted mean of the starters' fit there). A slot not in `package` is read
   *  from the first package that has it. */
  slots: Partial<Record<ChartSlot, number>>;
}

export const UNIT_IDS = ['passing', 'rushing', 'protection', 'passRush', 'runDefense', 'coverage', 'special'] as const;
export type UnitId = (typeof UNIT_IDS)[number];

export interface ChartConfig {
  situations: SituationConfig;
  rotation: RotationConfig;
  units: Record<UnitId, UnitSpec>;
  /** Players listed per slot by auto-fill (starter included) (3). */
  depthPerSlot: number;
  /** An empty starter slot counts as this fit in unit ratings (25). */
  emptyFit: number;
  /** Below this familiarity a starter is flagged as out of position (0.5). */
  warnFamiliarity: number;
  /** Players on the field per side (11); a package with another count is illegal. */
  onField: number;
  /** Offense: at least this many on the line (7), exactly `linemen` interior linemen (5) and one QB. */
  minOnLine: number;
  linemen: number;
}

export const DEFAULT_CHART_CONFIG: ChartConfig = {
  situations: { goalLineYds: 3, shortYardageDistance: 2, shortYardageDowns: [3, 4], twoMinuteSeconds: 120 },
  rotation: {
    shares: { RB: [0.7, 0.3], X: [0.9, 0.1], Z: [0.9, 0.1], H: [0.85, 0.15], Y: [0.85, 0.15], LE: [0.75, 0.25], RE: [0.75, 0.25], LDT: [0.7, 0.3], RDT: [0.7, 0.3], WLB: [0.9, 0.1], SLB: [0.85, 0.15] },
    perSnap: 0.03,
    perSnapByPosition: { DT: 0.05, DE: 0.045, RB: 0.045, LB: 0.035, OT: 0.02, OG: 0.02, C: 0.02, QB: 0.01 },
    recoverPerSnap: 0.05,
    subAt: 0.6,
  },
  units: {
    passing: { label: 'Passing', package: 'off_base', slots: { QB: 3, X: 1, Z: 1, H: 1, Y: 0.75 } },
    rushing: { label: 'Rushing', package: 'off_base', slots: { RB: 2.5, LT: 0.5, LG: 0.75, C: 0.75, RG: 0.75, RT: 0.5, Y: 0.5 } },
    protection: { label: 'Protection', package: 'off_base', slots: { LT: 1.5, LG: 1, C: 1, RG: 1, RT: 1.25, Y: 0.25 } },
    passRush: { label: 'Pass rush', package: 'def_nickel', slots: { LE: 1.5, RE: 1.5, LDT: 1, RDT: 1 } },
    runDefense: { label: 'Run defense', package: 'def_base', slots: { LDT: 1, RDT: 1, LE: 0.75, RE: 0.75, MLB: 1, WLB: 0.5, SLB: 0.5, SS: 0.5 } },
    coverage: { label: 'Coverage', package: 'def_nickel', slots: { CB1: 1.5, CB2: 1.5, NB: 1, FS: 1, SS: 0.75, WLB: 0.25, MLB: 0.25 } },
    special: { label: 'Special teams', package: 'st_fg', slots: { K: 1, P: 1, KR: 0.5, PR: 0.5 } },
  },
  depthPerSlot: 3,
  emptyFit: 25,
  warnFamiliarity: 0.5,
  onField: 11,
  minOnLine: 7,
  linemen: 5,
};
