import type { DefenseRole, OffenseRole } from './disk';
import type { LearnPrior } from './learning';

/** A spot in a run play's design: `x` yards toward the play side from the ball, `y` yards past the LOS (negative = backfield). */
export interface PlayPoint {
  x: number;
  y: number;
  /** Fraction of top speed heading to this point (default 1). */
  speed?: number;
}

export const RUN_SCHEMES = ['zone', 'gap', 'draw'] as const;
/**
 * `zone`: every blocker takes the man in his play-side gap and drives him; the back reads the lanes.
 * `gap`: down blocks toward the back side, pullers lead through the hole (power, counter).
 * `draw`: the line pass-sets, the QB drops, the back takes it late.
 */
export type RunScheme = (typeof RUN_SCHEMES)[number];

export const PULLERS = ['backsideGuard', 'backsideTackle'] as const;
export type Puller = (typeof PULLERS)[number];

/** One designed run. Mirrored by the call's direction: `x > 0` is always the play side. */
export interface RunPlayDef {
  id: string;
  label: string;
  scheme: RunScheme;
  /** The designed hole: where the back aims to cross the LOS. */
  hole: PlayPoint;
  /** Lanes the back reads at the handoff, as x offsets from the hole (0 = the hole; negative = cutback). */
  reads: number[];
  /** The QB's path to the mesh. */
  qbPath: PlayPoint[];
  /** The ball carrier's path to the mesh and on to the hole. */
  backPath: PlayPoint[];
  /** The handoff can't happen before this, ms after the snap. */
  handoffAfterMs: number;
  /** Linemen who pull to lead through the hole (`gap` scheme). */
  pullers: Puller[];
  /**
   * Direct snap: the ball goes straight to the carrier at the snap (no mesh, no handoff), from wherever he lines up
   * (a back in the shotgun, a wildcat look with the QB split out). The QB, if any, doesn't run `qbPath`.
   */
  directSnap?: boolean;
}

/** The run game: the plays, who blocks whom, and the blocks themselves. */
export interface RunConfig {
  plays: RunPlayDef[];
  /** Offense roles that block on a run (the rest of the receivers block once the back has it). */
  blockers: OffenseRole[];
  /**
   * Offense roles that may carry a designed run when the call names a `carrierId` (`setRun` / `callPlay`). Default
   * `['RB']`: a named man of another role is ignored and the first back carries, exactly as with no `carrierId`.
   * Add `'WR'`, `'TE'`, `'QB'` to let the call hand it to them (docs/decisions/designer_all_eleven_duties.md).
   * Mesh limit: a mesh play (insideZone etc.) never hands to a WR/TE on the line, who is past `meshReachYds` (3), so
   * the QB keeps it; only a direct snap (`directPower`) and a QB carrier work for such a man (`iso` meshes with a back, so it can't hand to a WR/TE; see `canReceiveHandoff`).
   */
  carrierRoles: OffenseRole[];
  /** Fullbacks: backs other than the carrier lead through the hole and take a box defender left over (like a puller). */
  leadBacks: boolean;
  /** Defense roles in the box: blocked by the line, and they attack the ball from the snap. */
  front: DefenseRole[];
  /** Linebackers read run this long after the snap (until then they play their pass coverage), in ms. */
  lbReadMs: number;
  /** The handoff happens once the back is this close to the QB, in yards… */
  meshRadiusYds: number;
  /** …or, if they missed, this close once `meshLateMs` more have passed (a long reach), in yards… */
  meshReachYds: number;
  meshLateMs: number;
  /** …and if the mesh never comes, the QB keeps it and runs this long after the handoff could first have happened, in ms. */
  keepAfterMs: number;
  /** A run blocker fires out and takes on his man within (both radii + this), in yards. */
  engageMarginYds: number;
  /** Assigning blocks: a zone blocker looks for a man this far to his play side, a down blocker this far to his back side, in yards. */
  zoneReachYds: number;
  downReachYds: number;
  /** Zone blocking: each lineman on the line, from the play side, gets the blocker whose play-side gap he's in (off: each blocker, from the play side, takes the nearest man to his play side). */
  zoneByDefender: boolean;
  /** Assigning blocks: defenders deeper than this past the LOS are second level (blocked by whoever is left, nearest first), in yards. */
  secondLevelYds: number;
  /** Assigning blocks: cost per yard a defender is off the line (blockers take the line before the linebackers). */
  depthCostPerYd: number;
  /** Power on a run block: `runBlock`/`blockShedding` weight and `strength` weight (each rating's Δ in −1…1). */
  power: { technique: number; strength: number };
  /** How fast a block moves the defender along the drive direction, in yd/s: `base + perPower · (block − defender)`, clamped. */
  push: { baseYdsPerS: number; perPowerYdsPerS: number; maxYdsPerS: number; minYdsPerS: number };
  /** Getting off a run block: chance per second, `(base + growth · seconds) · max(minFactor, 1 + perPower · (defender − block))`. */
  shed: { basePerS: number; growthPerS2: number; perPower: number; minFactor: number; freeMs: number };
  /**
   * Losing the rep at the snap: when a run block starts, the defender beats
   * it outright (he's free in the backfield) with this chance, multiplied by
   * `max(minFactor, 1 + perPower · (defender − block))`. Seeded.
   */
  penetration: { chance: number; perPower: number; minFactor: number };
  /** Defenders off the front (the secondary) play their pass coverage this long after the snap before they read run and come up, in ms. */
  secondaryReadMs: number;
  /** The auto carrier follows the lane until he's this far past the LOS, then runs to daylight, in yards. */
  laneDepthYds: number;
  /** Reading a lane: cost per yard of the lane from the hole (backs prefer the design). */
  readCostPerYd: number;
  /** Before he's through the line the back switches lanes when another is this much better (yards of room), in yards. */
  recutMarginYds: number;
  /**
   * The engine-run back's lane is his call (decision `runLane`, config/learning.ts: the read at the hole, a cutback
   * left of it, a bounce right of it): each lane's score gains `yardsPerEpa` yards of room per point of that kind's
   * shrunk EPA edge in his record (`priorTries`), held to ±`maxShiftYds`. No record: the read exactly as without it (no roll).
   */
  learn: LearnPrior & { yardsPerEpa: number; maxShiftYds: number };
  /**
   * Run fits: at the snap every box defender takes a gap (the spaces between the blockers on the line, plus one
   * outside each end) and plays it until the ball declares: linemen attack through it, linebackers fill it once they
   * read run (`lbReadMs`). The whole front slides with the ball's flow (`flow`: yards of slide per yard the ball has
   * moved across, linemen and linebackers), never more than `maxFlowYds`; with `contain`, the widest man on the side
   * the ball is leaving stays home for the cutback and the bootleg. A defender leaves his gap for the ball once the
   * carrier is within `releaseYds` of it across the field or `declareYds` past the line. Off: the box goes straight
   * for the ball from the snap.
   */
  fit: {
    enabled: boolean;
    /** The outside gaps sit this far outside the last blocker on each end, in yards. */
    outsideGapYds: number;
    flow: { DL: number; LB: number };
    maxFlowYds: number;
    contain: boolean;
    releaseYds: number;
    declareYds: number;
    /** Linemen attack this far into the backfield through their gap; linebackers fill this far past the line, in yards. */
    penetrateYds: number;
    fillYds: number;
  };
  /**
   * A defender still engaged in a run block can get a hand on a carrier who runs within reach of him: a tackle try at
   * `factor` of the usual chance, times `max(minFactor, 1 + perPower · (defender − block))` (a defender winning his
   * block gets off it to tackle). 0 = blocked defenders can't tackle at all.
   */
  engagedTackle: { factor: number; perPower: number; minFactor: number };
  /** Traffic: a carrier within `radiusYds` of a block (its contact point) runs at `speedFactor` of his speed (bodies in the way). */
  traffic: { radiusYds: number; speedFactor: number };
  /**
   * The run game by the men's real bodies (2026-12-28, docs/decisions/run_blocking.md; on since its re-pin the same day; off,
   * every snap plays to the bit as before). No number of its own:
   *
   * - **A back has a skill player's legs.** A running back's top speed is read from the corner's
   *   (`disks.roles.CB.maxSpeed`) in place of `disks.roles.RB.maxSpeed` (which is not read while this is on), then his own speed rating
   *   and body as before. He is the same man on every play, so his routes and checkdowns are faster too.
   *   Off, the league's average back tops out at 8.94 yd/s against a linebacker's 9.05, a safety's 9.65 and a corner's
   *   9.74, so no back outruns anybody.
   * - **A run block is the two bodies against each other.** Mass in a run block (`body.block.run`) is the two men's real
   *   weights against each other (`weightEdgeUnits`, as the contact moves have it), not each man's against his own
   *   position's average. Off, the average guard on the average linebacker is an even fight.
   */
  bodies: { enabled: boolean };
}

export const DEFAULT_RUN_PLAYS: RunPlayDef[] = [
  {
    id: 'insideZone',
    label: 'Inside zone',
    scheme: 'zone',
    hole: { x: 1.6, y: 1 },
    reads: [0, -3.2, 3.2],
    qbPath: [{ x: 0, y: -5.5, speed: 0.5 }],
    backPath: [{ x: 0.8, y: -4.8, speed: 0.8 }, { x: 1.6, y: 0 }, { x: 1.6, y: 4 }],
    handoffAfterMs: 300,
    pullers: [],
  },
  {
    id: 'outsideZone',
    label: 'Outside zone',
    scheme: 'zone',
    hole: { x: 5.5, y: 1 },
    reads: [0, -3.2, 4],
    qbPath: [{ x: 0.8, y: -5.5, speed: 0.5 }],
    backPath: [{ x: 1.6, y: -5, speed: 0.9 }, { x: 5.5, y: -1 }, { x: 5.5, y: 4 }],
    handoffAfterMs: 150,
    pullers: [],
  },
  {
    id: 'sweep',
    label: 'Sweep',
    scheme: 'zone',
    hole: { x: 9, y: 0.5 },
    reads: [0, 4, -3.2],
    qbPath: [{ x: 1.2, y: -5.5, speed: 0.5 }],
    backPath: [{ x: 2.5, y: -5.5, speed: 1 }, { x: 9, y: -2 }, { x: 9.5, y: 4 }],
    handoffAfterMs: 120,
    pullers: [],
  },
  {
    id: 'toss',
    label: 'Toss',
    scheme: 'zone',
    hole: { x: 11, y: 0 },
    reads: [0, 4, 8],
    qbPath: [{ x: 0.6, y: -4.5, speed: 0.4 }],
    backPath: [{ x: 4, y: -6, speed: 1 }, { x: 11, y: -2.5 }, { x: 11.5, y: 4 }],
    handoffAfterMs: 0,
    pullers: [],
  },
  {
    id: 'power',
    label: 'Power',
    scheme: 'gap',
    hole: { x: 2.4, y: 1 },
    reads: [0, 1.6],
    qbPath: [{ x: 0, y: -5.5, speed: 0.5 }],
    backPath: [{ x: 0.8, y: -4.8, speed: 0.7 }, { x: 2.4, y: -1 }, { x: 2.4, y: 4 }],
    handoffAfterMs: 400,
    pullers: ['backsideGuard'],
  },
  {
    id: 'counter',
    label: 'Counter',
    scheme: 'gap',
    hole: { x: 2.4, y: 1 },
    reads: [0, 1.6],
    qbPath: [{ x: 0, y: -5.5, speed: 0.5 }],
    backPath: [{ x: -1.2, y: -5.2, speed: 0.6 }, { x: 0.4, y: -4.6, speed: 0.7 }, { x: 2.4, y: -1 }, { x: 2.4, y: 4 }],
    handoffAfterMs: 550,
    pullers: ['backsideGuard', 'backsideTackle'],
  },
  {
    id: 'draw',
    label: 'Draw',
    scheme: 'draw',
    hole: { x: 0.8, y: 1 },
    reads: [0, -3, 3],
    qbPath: [{ x: 0, y: -7, speed: 0.6 }],
    backPath: [{ x: 0.6, y: -5.4, speed: 0.25 }, { x: 0.8, y: -4.5, speed: 0.7 }, { x: 0.8, y: 0, speed: 1 }, { x: 0.8, y: 4 }],
    handoffAfterMs: 650,
    pullers: [],
  },
];

/** Runs not in the default book: primitives a play designer (or a staff inventing plays) can use. */
export const EXTRA_RUN_PLAYS: RunPlayDef[] = [
  {
    id: 'directPower',
    label: 'Direct snap power',
    scheme: 'gap',
    hole: { x: 2.4, y: 1 },
    reads: [0, 1.6],
    qbPath: [],
    backPath: [{ x: 1, y: -3, speed: 0.8 }, { x: 2.4, y: -0.5 }, { x: 2.4, y: 4 }],
    handoffAfterMs: 0,
    pullers: ['backsideGuard'],
    directSnap: true,
  },
  {
    id: 'iso',
    label: 'Iso (fullback leads)',
    scheme: 'gap',
    hole: { x: 0.8, y: 1 },
    reads: [0, 2.4, -2.4],
    qbPath: [{ x: 0, y: -3.5, speed: 0.5 }],
    backPath: [{ x: 0.3, y: -4, speed: 0.7 }, { x: 0.8, y: 0 }, { x: 0.8, y: 4 }],
    handoffAfterMs: 450,
    pullers: [],
  },
];

export const DEFAULT_RUN: RunConfig = {
  plays: DEFAULT_RUN_PLAYS,
  blockers: ['OL', 'TE'],
  carrierRoles: ['RB'],
  leadBacks: true,
  front: ['DL', 'LB'],
  lbReadMs: 350,
  meshRadiusYds: 1.6,
  meshReachYds: 3,
  meshLateMs: 250,
  keepAfterMs: 800,
  engageMarginYds: 1,
  zoneReachYds: 1.2,
  downReachYds: 1.2,
  zoneByDefender: true,
  secondLevelYds: 2.5,
  depthCostPerYd: 0.6,
  power: { technique: 0.7, strength: 0.3 },
  push: { baseYdsPerS: 0.6, perPowerYdsPerS: 1.2, maxYdsPerS: 2.5, minYdsPerS: -1.5 },
  shed: { basePerS: 0.05, growthPerS2: 0.08, perPower: 1.5, minFactor: 0.1, freeMs: 700 },
  penetration: { chance: 0.06, perPower: 1, minFactor: 0.2 },
  secondaryReadMs: 800,
  laneDepthYds: 2,
  readCostPerYd: 0.4,
  recutMarginYds: 1.5,
  // A lane kind that has paid him a quarter point a play more than his average reads 1.5 yd roomier.
  learn: { enabled: true, priorTries: 12, yardsPerEpa: 6, maxShiftYds: 3 },
  fit: { enabled: true, outsideGapYds: 1.6, flow: { DL: 0.35, LB: 0.75 }, maxFlowYds: 6, contain: true, releaseYds: 1.8, declareYds: 0.5, penetrateYds: 1, fillYds: 0.8 },
  engagedTackle: { factor: 0.12, perPower: 1, minFactor: 0.2 },
  traffic: { radiusYds: 1.3, speedFactor: 0.75 },
  bodies: { enabled: true },
};
