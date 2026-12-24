import type { CoverageType } from '../defense';

/** The kinds of play the defense tells apart: a run, a pass by how deep the ball goes, and a pass off a run fake. */
export const AD_KINDS = ['run', 'short', 'medium', 'deep', 'fake'] as const;
export type AdKind = (typeof AD_KINDS)[number];

/** EPA a snap each kind of play (in `AD_KINDS` order) makes against a call. */
export type AdHeld = readonly [run: number, short: number, medium: number, deep: number, fake: number];

/** What the defense learns from your calls in this game (`sim/next/ad_learn.ts`). */
export interface AdLearnConfig {
  /** Snaps of film kept, and how many it takes for one to count half (recent calls weigh more). */
  window: number;
  halfLifeSnaps: number;
  /** A snap at another distance (short, medium, long) counts this much toward this one. */
  otherBand: number;
  /** Pseudo-snaps of what anyone would call here: thin film stays close to it. */
  priorSnaps: number;
  /** A kind called this much more than usual (a share of snaps) is a full lean. */
  fullLean: number;
  /** The most often a sure defense swaps its coordinator's call for one that holds yours. Never all the time: it stays beatable and unreadable. */
  maxSwap: number;
  /** A swap's draw: weight = the coordinator's odds × e^(`perEpa` × EPA saved); no call falls under `menuFloor` of the menu. */
  perEpa: number;
  menuFloor: number;
  /** Air yards past the line: under `shortAirYds` is a short throw, from `deepAirYds` a deep one. */
  shortAirYds: number;
  deepAirYds: number;
  /** The ball went to a side when it got this far across from the snap, in yards. */
  sideYds: { run: number; pass: number };
  sidePriorSnaps: number;
  /** The side lean (0–1) that starts a shade, and the one that is a full shade. */
  sideFrom: number;
  sideFull: number;
  /** A concept called `times` in your last `window` snaps is a pet play: its kind is keyed on by `extra` more. */
  pet: { window: number; times: number; extra: number };
  /** How it plays what it keys on, at a full lean; each has its price. */
  keys: {
    /** On the run: linebackers read it this much sooner, and bite this much longer on a fake. */
    run: { readFaster: number; biteLonger: number };
    /** On any pass: linebackers read a run this much later. */
    pass: { readSlower: number };
    /** On the fake: they bite this much shorter. */
    fake: { biteShorter: number };
    /** On the short game: underneath men break sooner and from further, sit shallower and carry less (the window behind them). */
    short: { reactFaster: number; rangeYds: number; shallowerYds: number; carryLessYds: number };
    /** On the middle distance: underneath men drop deeper and break from further (the flats and drags are free). */
    medium: { deeperYds: number; rangeYds: number };
    /** On the deep ball: deep men and man cushions back off (room underneath). */
    deep: { deeperYds: number; cushionYds: number; manCushionYds: number };
    /** On a side: the whole defense lines up this far over (the engine holds it to `defense.shade.maxYds`); the other side is light. */
    shadeYds: number;
  };
  /** What each call allows, without and with a blitzer. Measured: see docs/decisions/next_ad.md. */
  holds: Record<CoverageType, readonly [AdHeld, AdHeld]>;
  salt: number;
}

const Z: AdHeld = [0, 0, 0, 0, 0];

export const DEFAULT_AD_LEARN: AdLearnConfig = {
  window: 40,
  halfLifeSnaps: 14,
  otherBand: 0.4,
  priorSnaps: 6,
  fullLean: 0.35,
  maxSwap: 0.65,
  perEpa: 6,
  menuFloor: 0.02,
  shortAirYds: 7,
  deepAirYds: 16,
  sideYds: { run: 1.5, pass: 3 },
  sidePriorSnaps: 4,
  sideFrom: 0.25,
  sideFull: 0.7,
  pet: { window: 10, times: 4, extra: 0.35 },
  keys: {
    run: { readFaster: 0.7, biteLonger: 0.8 },
    pass: { readSlower: 0.8 },
    fake: { biteShorter: 0.6 },
    short: { reactFaster: 0.5, rangeYds: 2, shallowerYds: 1.5, carryLessYds: 3 },
    medium: { deeperYds: 2, rangeYds: 1 },
    deep: { deeperYds: 3, cushionYds: 1.5, manCushionYds: 1.5 },
    shadeYds: 2,
  },
  holds: { zone: [Z, Z], cover3: [Z, Z], man: [Z, Z], hybrid: [Z, Z], cover1: [Z, Z], quarters: [Z, Z], sink: [Z, Z], trap: [Z, Z], runBlitz: [Z, Z], tampa: [Z, Z], poach: [Z, Z] },
  salt: 0x51ed270b,
};
