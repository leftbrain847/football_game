/**
 * Smarter offense (lane AO of docs/away/queue.md): the offense attacks what you give it. Off by default: with
 * `enabled` false nothing here is read. The caller is engine/src/sim/next/ao_caller.ts.
 */
import type { CoverageType } from '../defense';
import type { ReceiverSlot } from '../plays';
import type { RatingKey } from '../ratings';

/** What a play is worth in expected points: its own average, what each coverage adds to it, and what a blitz adds. */
export interface AoEdgeRow {
  own: number;
  coverage: Record<CoverageType, number>;
  blitz: number;
}

export interface NextAoConfig {
  enabled: boolean;
  /** Salt on the snap's seed for the draw. */
  salt: number;
  /** Reading the defense from the snaps it has shown. */
  read: {
    /** An ordinary coordinator's odds count as this many snaps before any is seen. */
    priorSnaps: number;
    /** Each older snap counts this much of the next. */
    fade: number;
    /** A snap at another distance (short, medium, long) counts this much. */
    otherBand: number;
  };
  /**
   * How hard an expected point against what the defense shows pulls (in log odds), and how much of a play's own average
   * counts in it: at 1 it would call the engine's strongest plays all day, at 0 it could lean on a weak play just because
   * it is less weak than usual.
   */
  habitPull: number;
  ownShare: number;
  /** What its own calls have gained this game: pull per expected point, the snaps of doubt, and the most one snap counts. */
  results: { pull: number; priorSnaps: number; capEpa: number };
  /** The most that habits and results together multiply or divide a play's odds. */
  maxTilt: number;
  /** The share of every call left to the usual odds, so it can always surprise. */
  surprise: number;
  /** A play called on the last snap, or the one before it, is this likely to come straight back. */
  repeat: { last: number; before: number };
  /** The table row every play-action pass reads. */
  playAction: string;
  /** Plays that work off earlier ones: after `need` of the calls in `after` since it was last used, `ready`; after none, `cold`. */
  setups: { plays: string[]; after: string[]; need: number; ready: number; cold: number }[];
  /**
   * Play action works as well as the run it fakes: the linebackers' bite (`plays.biteMs`) is times `cold` with no run
   * shown since the last fake, and grows by `perRun` a run (a run of `goodYds` or more counts `good`, one stuffed for
   * `stuffedYds` or less counts `stuffed`), up to `most`.
   */
  bite: { cold: number; perRun: number; goodYds: number; good: number; stuffedYds: number; stuffed: number; most: number };
  /**
   * The check at the line: a run called into a loaded box (`boxMen` or more within `boxWideYds` of the ball and
   * `boxDeepYds` of the line, at most `deepMen` beyond `deepYds`) becomes a pass, this often. It is read as `looksLike`. Not from
   * `minYardsToGoal` or closer, where every defense crowds the line, nor with a late lead to protect. `salt`: whether it
   * checks; `pickSalt`: to what (a draw of its own: the first call's would favour the first passes in the book).
   */
  check: { chance: number; boxMen: number; boxWideYds: number; boxDeepYds: number; deepMen: number; deepYds: number; minYardsToGoal: number; looksLike: CoverageType; salt: number; pickSalt: number };
  /** The opening script: its lines (shuffled by the game's seed), and when it holds. */
  script: {
    snaps: number;
    lines: ('insideRun' | 'outsideRun' | 'short' | 'medium' | 'deep')[];
    outsideRuns: string[];
    maxDistance: number;
    minYardsToGoal: number;
    /** Odds of a play that fits the line, and of one already shown. */
    boost: number;
    used: number;
    salt: number;
  };
  /** Taking a shot: the moments (second and short, first down after a takeaway or a big gain), the field, the rest between. */
  shot: { secondAndShortYds: number; afterGainYds: number; minYardsToGoal: number; maxYardsToGoal: number; restSnaps: number; boost: number };
  /** The two-minute drill: behind or level late, or with the half ending and a score in reach. */
  twoMinute: {
    withinSeconds: number;
    /** Before halftime it hurries only from this close. */
    halfMaxYardsToGoal: number;
    /** A field goal is in range from here (an offense that kicks them). */
    fieldGoalYardsToGoal: number;
    /** Game clock a hurried snap uses, and the play alone (what it uses with a timeout after it). */
    secondsPerSnap: number;
    playSeconds: number;
    /** Runs: in general, and `runLate` from `runSeconds` down; with a timeout left and only `easyYdsPerSnap` needed a snap; at the goal line, the usual odds. */
    run: number;
    runWithTimeouts: number;
    easyYdsPerSnap: number;
    goalLineYds: number;
    runSeconds: number;
    runLate: number;
    /** Deep and short passes when little is needed (`Near`) and when `deepYdsPerSnap` or more is (`Far`). */
    deepYdsPerSnap: number;
    deepNear: number;
    deepFar: number;
    shortNear: number;
    shortFar: number;
    /** One snap left: everyone deep, from outside this many yards. */
    lastPlaySeconds: number;
    lastPlayMinYds: number;
  };
  /**
   * Taking the points before a half runs out: a field goal on any down, at least this likely, with no more than this many
   * seconds left (`goalSeconds` from `goalYds` or closer). Behind with `noPuntSeconds` or fewer in the game: no punts.
   */
  endOfHalf: { kickWithinSeconds: number; goalYds: number; goalSeconds: number; minChance: number; noPuntSeconds: number };
  /** Protecting a lead late: runs up, passes down; the usual odds from `passFromDistance` on third or fourth down. */
  milk: { withinSeconds: number; run: number; pass: Record<'short' | 'medium' | 'deep', number>; passFromDistance: number };
  /** Your weak man and their best one: ratings read as if in man coverage, and what throws at each receiver have done today. */
  matchup: {
    /** How hard an expected point pulls (log odds). */
    pull: number;
    /** The ratings that make a receiver a star, and a defender weak, and the average rating step (−1…1) `man` was measured at. */
    receiver: RatingKey[];
    starAt: number;
    defender: RatingKey[];
    weakAt: number;
    /** Today's throws to him: the share of their mean kept, the throws of doubt, the most one counts. */
    results: number;
    priorThrows: number;
    capEpa: number;
  };
  /** What each pass gains (expected points a snap, measured and shrunk by a fifth) when the man over a slot is weak, and when its receiver is a star; `any`: a pass with no row. */
  man: Record<string, { weak: Record<ReceiverSlot, number>; star: Record<ReceiverSlot, number> }>;
  /** Who each pass goes to, as shares of its snaps (measured); a pass with no row uses `readShare` down its reads. */
  share: Record<string, Partial<Record<ReceiverSlot, number>>>;
  readShare: number[];
  /** Each play against each coverage (measured: see docs/decisions/next_offense.md). */
  edge: Record<string, AoEdgeRow>;
  /** Rows for plays with none of their own. */
  edgeFallback: Record<'run' | 'short' | 'medium' | 'deep', string>;
}

/** Measured in the engine: neutral players, 480 snaps a cell over six down, distance and field spots, shrunk by a fifth. */
const EDGE: Record<string, AoEdgeRow> = {
  insideZone: { own: 0.13, coverage: { zone: 0.05, cover3: 0.07, man: 0, hybrid: 0, cover1: 0, quarters: 0.05, sink: 0.11, trap: 0.09, runBlitz: -0.17, tampa: -0.09, poach: -0.12 }, blitz: -0.1 },
  outsideZone: { own: 0.29, coverage: { zone: 0.17, cover3: 0.24, man: -0.04, hybrid: -0.04, cover1: 0.06, quarters: 0.15, sink: 0.11, trap: 0.15, runBlitz: -0.61, tampa: -0.11, poach: -0.08 }, blitz: -0.16 },
  power: { own: 0.14, coverage: { zone: 0.22, cover3: 0.1, man: -0.28, hybrid: -0.28, cover1: -0.27, quarters: 0.04, sink: 0.21, trap: 0.23, runBlitz: -0.1, tampa: 0.17, poach: -0.04 }, blitz: -0.02 },
  sweep: { own: 0.5, coverage: { zone: 0.16, cover3: 0.01, man: 0.18, hybrid: 0.18, cover1: 0.23, quarters: 0.16, sink: 0.01, trap: 0.18, runBlitz: -0.74, tampa: -0.21, poach: -0.14 }, blitz: -0.23 },
  toss: { own: 0.09, coverage: { zone: 0.16, cover3: 0.33, man: -0.33, hybrid: -0.33, cover1: -0.34, quarters: 0.47, sink: 0.09, trap: 0.08, runBlitz: -0.36, tampa: -0.02, poach: 0.26 }, blitz: 0 },
  counter: { own: -0.07, coverage: { zone: 0.16, cover3: -0.1, man: -0.08, hybrid: -0.08, cover1: -0.17, quarters: 0.08, sink: 0.08, trap: 0.16, runBlitz: -0.11, tampa: -0.03, poach: 0.1 }, blitz: -0.1 },
  draw: { own: 0.11, coverage: { zone: 0.27, cover3: 0.11, man: 0.02, hybrid: 0.02, cover1: -0.29, quarters: 0.09, sink: 0.18, trap: 0.27, runBlitz: -0.41, tampa: -0.21, poach: -0.05 }, blitz: -0.22 },
  slants: { own: 0.33, coverage: { zone: -0.01, cover3: -0.34, man: 0.12, hybrid: 0.12, cover1: 0.14, quarters: -0.05, sink: 0.16, trap: 0.05, runBlitz: -0.05, tampa: 0.03, poach: -0.18 }, blitz: 0.13 },
  stick: { own: 0.27, coverage: { zone: 0.14, cover3: 0.27, man: -0.26, hybrid: -0.26, cover1: -0.4, quarters: 0.34, sink: 0.01, trap: 0.14, runBlitz: -0.34, tampa: 0, poach: 0.36 }, blitz: 0.22 },
  curlFlat: { own: 0.22, coverage: { zone: -0.09, cover3: -0.01, man: -0.03, hybrid: -0.03, cover1: -0.02, quarters: 0.22, sink: 0.01, trap: -0.04, runBlitz: -0.02, tampa: 0.05, poach: -0.04 }, blitz: 0.03 },
  mesh: { own: 0.3, coverage: { zone: -0.17, cover3: 0.49, man: 0.24, hybrid: 0.24, cover1: -0.13, quarters: 0.34, sink: -0.31, trap: -0.33, runBlitz: 0.11, tampa: -0.28, poach: -0.21 }, blitz: 0.28 },
  smash: { own: 0.19, coverage: { zone: 0.17, cover3: -0.22, man: -0.03, hybrid: -0.03, cover1: 0.01, quarters: -0.22, sink: 0.12, trap: 0.14, runBlitz: -0.01, tampa: 0.27, poach: -0.21 }, blitz: 0.11 },
  drive: { own: -0.01, coverage: { zone: -0.17, cover3: -0.25, man: 0.42, hybrid: 0.42, cover1: 0.04, quarters: 0.05, sink: -0.08, trap: -0.24, runBlitz: -0.05, tampa: 0.04, poach: -0.17 }, blitz: 0.36 },
  fourVerticals: { own: -0.11, coverage: { zone: -0.06, cover3: -0.26, man: 0.34, hybrid: 0.34, cover1: 0.34, quarters: -0.13, sink: -0.19, trap: -0.02, runBlitz: -0.11, tampa: -0.1, poach: -0.15 }, blitz: 0.15 },
  paBoot: { own: 0.32, coverage: { zone: -0.37, cover3: -0.36, man: 0.16, hybrid: 0.16, cover1: 0.14, quarters: -0.02, sink: -0.05, trap: 0.51, runBlitz: 0.14, tampa: -0.05, poach: -0.26 }, blitz: -0.31 },
  avgRun: { own: 0.17, coverage: { zone: 0.17, cover3: 0.11, man: -0.08, hybrid: -0.08, cover1: -0.11, quarters: 0.15, sink: 0.11, trap: 0.17, runBlitz: -0.36, tampa: -0.07, poach: -0.01 }, blitz: -0.12 },
  avgShort: { own: 0.27, coverage: { zone: 0.01, cover3: -0.03, man: -0.06, hybrid: -0.06, cover1: -0.09, quarters: 0.17, sink: 0.06, trap: 0.05, runBlitz: -0.14, tampa: 0.03, poach: 0.05 }, blitz: 0.13 },
  avgMedium: { own: 0.16, coverage: { zone: -0.06, cover3: 0.01, man: 0.21, hybrid: 0.21, cover1: -0.03, quarters: 0.06, sink: -0.09, trap: -0.14, runBlitz: 0.02, tampa: 0.01, poach: -0.2 }, blitz: 0.25 },
  avgDeep: { own: 0.11, coverage: { zone: -0.21, cover3: -0.31, man: 0.25, hybrid: 0.25, cover1: 0.24, quarters: -0.07, sink: -0.12, trap: 0.24, runBlitz: 0.02, tampa: -0.08, poach: -0.21 }, blitz: -0.08 },
};

export const DEFAULT_NEXT_AO: NextAoConfig = {
  enabled: false,
  salt: 0x3ad8025f,
  read: { priorSnaps: 4, fade: 0.93, otherBand: 0.4 },
  habitPull: 3,
  ownShare: 0.5,
  results: { pull: 0.5, priorSnaps: 3, capEpa: 3 },
  maxTilt: 5,
  surprise: 0.1,
  repeat: { last: 0.4, before: 0.7 },
  playAction: 'paBoot',
  setups: [
    { plays: ['paBoot'], after: ['insideZone', 'outsideZone', 'sweep', 'toss', 'power', 'counter'], need: 2, ready: 2, cold: 0.4 },
    { plays: ['counter'], after: ['outsideZone', 'sweep', 'toss', 'power'], need: 2, ready: 1.8, cold: 0.6 },
    { plays: ['draw'], after: ['slants', 'stick', 'curlFlat', 'mesh', 'smash', 'drive', 'fourVerticals'], need: 3, ready: 1.6, cold: 0.5 },
    { plays: ['fourVerticals'], after: ['slants', 'stick', 'curlFlat', 'smash'], need: 2, ready: 1.5, cold: 0.8 },
  ],
  bite: { cold: 0.6, perRun: 0.3, goodYds: 4, good: 1.5, stuffedYds: 1, stuffed: 0.5, most: 2 },
  check: { chance: 0.5, boxMen: 8, boxWideYds: 8, boxDeepYds: 7, deepMen: 1, deepYds: 9, minYardsToGoal: 8, looksLike: 'runBlitz', salt: 0x6e1d9a43, pickSalt: 0x2b7c15d9 },
  script: {
    snaps: 8,
    lines: ['insideRun', 'short', 'outsideRun', 'medium', 'insideRun', 'short', 'outsideRun', 'deep'],
    outsideRuns: ['outsideZone', 'sweep', 'toss'],
    maxDistance: 10, minYardsToGoal: 10, boost: 5, used: 0.35, salt: 0x51ab3e77,
  },
  shot: { secondAndShortYds: 2, afterGainYds: 15, minYardsToGoal: 22, maxYardsToGoal: 65, restSnaps: 4, boost: 4 },
  twoMinute: {
    withinSeconds: 120, halfMaxYardsToGoal: 75, fieldGoalYardsToGoal: 35, secondsPerSnap: 16, playSeconds: 6,
    run: 0.3, runWithTimeouts: 0.7, easyYdsPerSnap: 5, goalLineYds: 4, runSeconds: 20, runLate: 0.02,
    deepYdsPerSnap: 15, deepNear: 0.4, deepFar: 2, shortNear: 1.5, shortFar: 0.7,
    lastPlaySeconds: 8, lastPlayMinYds: 20,
  },
  endOfHalf: { kickWithinSeconds: 9, goalYds: 3, goalSeconds: 5, minChance: 0.5, noPuntSeconds: 60 },
  milk: { withinSeconds: 240, run: 2.5, pass: { short: 0.6, medium: 0.5, deep: 0.15 }, passFromDistance: 5 },
  matchup: {
    pull: 5,
    receiver: ['speed', 'acceleration', 'routeRunning', 'hands'], starAt: 0.8,
    defender: ['speed', 'acceleration', 'coverage', 'awareness'], weakAt: 0.525,
    results: 1, priorThrows: 4, capEpa: 3,
  },
  man: {
    slants: { weak: { X: 0.08, Z: 0.06, Y: 0.04, H: 0.09, RB: -0.01 }, star: { X: 0.25, Z: 0.1, Y: -0.04, H: 0.17, RB: 0.08 } },
    fourVerticals: { weak: { X: 0.02, Z: 0.04, Y: 0.08, H: 0, RB: 0.02 }, star: { X: -0.05, Z: 0.02, Y: 0.05, H: -0.02, RB: 0.05 } },
    mesh: { weak: { X: 0.02, Z: -0.01, Y: 0.04, H: -0.02, RB: 0 }, star: { X: 0.08, Z: 0.02, Y: -0.04, H: -0.07, RB: 0.02 } },
    smash: { weak: { X: -0.01, Z: 0.01, Y: 0.04, H: -0.01, RB: -0.02 }, star: { X: -0.01, Z: 0.09, Y: 0.06, H: -0.01, RB: 0.1 } },
    paBoot: { weak: { X: -0.04, Z: 0, Y: 0.01, H: 0.06, RB: -0.03 }, star: { X: 0.2, Z: -0.02, Y: 0.01, H: 0.04, RB: 0.02 } },
    stick: { weak: { X: 0.09, Z: 0, Y: 0.02, H: 0.18, RB: 0 }, star: { X: 0.06, Z: -0.01, Y: 0.03, H: 0.34, RB: 0.01 } },
    curlFlat: { weak: { X: 0.02, Z: -0.01, Y: -0.01, H: 0.06, RB: 0.02 }, star: { X: 0.06, Z: 0.02, Y: 0.04, H: 0.1, RB: 0.02 } },
    drive: { weak: { X: 0.03, Z: 0.05, Y: 0.09, H: 0, RB: 0.07 }, star: { X: 0.04, Z: 0.25, Y: 0.03, H: 0.09, RB: 0.04 } },
    any: { weak: { X: 0.02, Z: 0.02, Y: 0.04, H: 0.05, RB: 0.01 }, star: { X: 0.08, Z: 0.06, Y: 0.02, H: 0.08, RB: 0.04 } },
  },
  share: {
    slants: { X: 0.23, Z: 0.04, Y: 0.3, H: 0.17, RB: 0.21 },
    fourVerticals: { X: 0.06, Z: 0.04, Y: 0.05, H: 0.04, RB: 0.49 },
    mesh: { X: 0.4, Z: 0.06, Y: 0.33, H: 0.07, RB: 0.06 },
    smash: { X: 0.02, Z: 0.32, Y: 0.19, H: 0.08, RB: 0.28 },
    paBoot: { X: 0.2, Z: 0.04, Y: 0.42, H: 0.1, RB: 0.09 },
    stick: { X: 0.13, Z: 0.02, Y: 0.19, H: 0.37, RB: 0.15 },
    curlFlat: { X: 0.28, Z: 0.02, Y: 0.22, H: 0.34, RB: 0.07 },
    drive: { X: 0.04, Z: 0.24, Y: 0.05, H: 0.07, RB: 0.4 },
  },
  readShare: [0.3, 0.25, 0.2, 0.1, 0.05],
  edge: EDGE,
  edgeFallback: { run: 'avgRun', short: 'avgShort', medium: 'avgMedium', deep: 'avgDeep' },
};
