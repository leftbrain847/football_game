import type { PlayDef, ReceiverSlot } from '../plays';
import type { PlayPoint, RunPlayDef } from '../run';

/**
 * New plays (lane PB of docs/away/queue.md). Off by default: with `enabled` false nothing here is read, by the
 * engine or the picker. The logic is `sim/next/pb_*.ts`.
 *
 * Option plays (RPO, read option): the line blocks the run and leaves one defender alone, the key. At the snap he
 * chooses (a side draw: the play's own rolls are untouched) to crash on the back or to sit. The QB rides the ball in
 * the back's belly for `rideMs`, then gives it by itself. Moving the stick before then pulls it: on a read option the
 * QB keeps it and runs, on an RPO he can still throw. A throw during the ride goes out at once.
 */
export interface PbOptionSpec {
  /** `read`: give or keep, reading the end man on the back side. `rpo`: give or throw, reading the linebacker by the target. */
  kind: 'read' | 'rpo';
  /** RPO: whose route the key is caught between the run and. */
  target?: ReceiverSlot;
}

/** A wide receiver's carry (jet sweep, end-around, reverse); points are in the play's frame, x the way he runs. */
export interface PbWideSpec {
  /** Who carries it; nobody there: the back runs it. */
  slot: ReceiverSlot;
  /** His path to the ball and across. */
  path: PlayPoint[];
  /** The back's fake (absent: he leads the way, or on a reverse carries it first). */
  fakePath?: PlayPoint[];
  /** A reverse: the play opens as its `runId`, the back's, and becomes this run when he hands it on. */
  reverse?: string;
}

/** A screen: who catches it, where he waits and who gets out in front. */
export interface PbScreenSpec {
  target: ReceiverSlot;
  side: 'strong' | 'weak' | 'own';
  /** `ball`: the path is from the ball; `man`: from where he lines up. x toward the screen's side, y past the line. */
  from: 'ball' | 'man';
  path: PlayPoint[];
  /** Linemen who release, 0 the tackle on the screen's side … 4 the far one. */
  linemen: number[];
  releaseMs: number;
  /** The first of them heads here, yards to the side and past the line; the rest fall in behind him. */
  leadX: number;
  leadY: number;
  /** When an engine-run QB throws it, ms after the snap. */
  throwMs: number;
}

/** A playbook entry with what the standard book can't say. A run here names one of `NextPbConfig.runs` or `run.plays`. */
export type PbPlayDef = PlayDef & {
  option?: PbOptionSpec;
  /** An RPO's run (a pass entry has no `runId` of its own). */
  optionRunId?: string;
  wide?: PbWideSpec;
  screen?: PbScreenSpec;
  /** Play action whose safeties may bite too. */
  shot?: true;
};

export interface PbOptionConfig {
  /** The ball is given this long after the snap unless it has been pulled or thrown, ms: the time there is to read the key. */
  rideMs: number;
  /** A back this far off his spot at the snap (motion) runs to the mesh (his path's second point) and waits, yards. */
  lateBackYds: number;
  /** A pull counts from this long after the snap, ms (a thumb already on the stick at the snap doesn't pull it blind). */
  pullFromMs: number;
  /** Stick share that pulls the ball. */
  pullShare: number;
  /** Chance the key crashes on the back, by kind. */
  crash: { read: number; rpo: number };
  /** The key shows which way he went after this long, ms: until then he holds his spot. */
  tellMs: number;
  /** A key who crashed keeps chasing the back this long after the pull, ms. */
  fooledMs: number;
  /** One who sat goes for the back this long after the give, ms. */
  sitReactMs: number;
  /** An RPO key who sat covers the target from this long after the snap: aimed this far ahead of him (seconds) and this share of the way in toward the ball. */
  coverMs: number;
  coverLeadS: number;
  coverInside: number;
  /** A keeper freezes the corners and safeties this long, ms, or until he is within `freezeBreakYds` of one. */
  freezeMs: number;
  freezeBreakYds: number;
  /** A crashing key aims this far ahead of the back, seconds of his run. */
  crashLeadS: number;
  /** After a pull the back is still carrying out his fake: no pitch to anyone for this long, ms. */
  noPitchMs: number;
  /** Where a sitting end waits, yards outside his own spot and past the line. */
  sit: { outYds: number; pastYds: number };
  /** Where a sitting RPO key drops to: this share of the way across to the target, this deep past the line in yards. */
  drop: { share: number; depthYds: number };
  /** An engine-run QB pulls it this long after the snap when he reads a pull, ms. */
  readMs: number;
  /** An engine-run QB reads the key wrong this often (× his awareness factor). */
  misread: number;
  /** A key a person steers has crashed once he is this much closer to the ball than he lined up, yards. */
  crashedYds: number;
  /** …and, on an RPO, this much more toward the ball than toward the receiver (coming up at him is covering him), yards. */
  crashedOverYds: number;
  /** This close to the receiver he has crashed only if he gained `onTargetOverYds` more on the ball than on him. */
  onTargetYds: number;
  onTargetOverYds: number;
  /** He is read by what he did once he has been steered this long in all, ms: a nudge isn't a choice. */
  steeredMs: number;
  /** A keeper heads this far outside the key's spot, yards. */
  keepOutsideYds: number;
  /** Receivers with no route close on a man off the line within `reachYds` during the ride, stopping `gapYds` in front of him. */
  stalk: { reachYds: number; gapYds: number };
}

export interface NextPbConfig {
  enabled: boolean;
  /** Added to the offense's book while on. */
  entries: PbPlayDef[];
  /** Added to `run.plays` while on (found by `runDefOf`). */
  runs: RunPlayDef[];
  option: PbOptionConfig;
  /**
   * A direct snap to a man lined up wide has to get to him: it is in the air for the distance past where a passer stands, at a toss's speed.
   * Off, he has it the moment the ball is snapped, however far off he is.
   */
  farSnap: boolean;
  wide: {
    /** The exchange happens once the two are this close, yards. */
    meshYds: number;
    /** Share of his speed the receiver runs at with the ball. */
    carrySpeed: number;
    /** By this long after the snap the man with the ball keeps it, ms. */
    lateMs: number;
    /** How far past the line (behind it) the back aims on his way to a reverse's exchange, yards. */
    reverseY: number;
    /** Linebackers go with the fake at this share of their speed until the receiver has the ball. */
    biteSpeed: number;
    /** With no fake to carry out, the back leads: from `fromMs` he takes the free man nearest a spot this far to the side and past the line, within `reachYds` of it. */
    lead: { fromMs: number; x: number; y: number; reachYds: number };
    /** One defender sets the edge `edgeYds` out and `pastYds` past the line, from `jetMs` after the snap on a jet sweep, `fooledMs` behind a fake (at the exchange at the latest). */
    force: { jetMs: number; fooledMs: number; edgeYds: number; pastYds: number; /** The runner is this far outside him: he lets go and chases. */ passedYds: number };
  };
  shot: {
    /** Chance each safety comes up at the fake, less `perAwareness` per point of his awareness edge, held to the limits. */
    biteChance: number;
    perAwareness: number;
    minChance: number;
    maxChance: number;
    /** He comes up from `seeMs` to `biteMs` after the snap, at this share of his speed, toward this depth past the line (yards). */
    seeMs: number;
    biteMs: number;
    speed: number;
    depthYds: number;
    /** One who stayed, nearest the first read, gets over the top of him: this far past him and this share of the way in toward the ball, aiming `capLeadS` ahead of him. */
    capYds: number;
    /** …and no shallower than this past the line. */
    capFloorYds: number;
    capInside: number;
    capLeadS: number;
  };
  screen: {
    /** Yards between the linemen out in front. */
    gapYds: number;
    /** Defenders this close to the catch point get a blocker, who stops this far in front of his man, yards. */
    reachYds: number;
    blockGapYds: number;
    /** An engine-run QB won't throw it with a defender this close to the target, yards. */
    coveredYds: number;
  };
}

export const PB_RUNS: RunPlayDef[] = [
  {
    // Inside zone from a longer ride: the back presses slowly across the QB's belly.
    id: 'zoneRide',
    label: 'Zone (ride)',
    scheme: 'zone',
    hole: { x: 1.6, y: 1 },
    reads: [0, -3.2, 3.2],
    qbPath: [{ x: 0.2, y: -4.9, speed: 0.3 }, { x: -0.6, y: -4.4, speed: 0.4 }],
    backPath: [{ x: 0.8, y: -4.8, speed: 0.45 }, { x: 0.3, y: -4.2, speed: 0.3 }, { x: 1.6, y: 0 }, { x: 1.6, y: 4 }],
    // The mesh window opens `meshLateMs` before the ride ends, so a back who is a step off still gets it.
    handoffAfterMs: 700,
    pullers: [],
  },
  {
    id: 'jetSweep',
    label: 'Jet sweep',
    scheme: 'zone',
    hole: { x: 10, y: 0.5 },
    reads: [0, 4, -3.5],
    // The receiver comes behind him: in front, an end turned inside by his block sat on the exchange.
    qbPath: [{ x: 0, y: -4.8, speed: 0.3 }],
    backPath: [{ x: 0, y: -4 }, { x: 10, y: -3 }],
    handoffAfterMs: 0,
    pullers: [],
  },
  {
    id: 'endAround',
    label: 'End-around',
    scheme: 'zone',
    hole: { x: 10, y: 0.5 },
    reads: [0, 4, -3.5],
    qbPath: [{ x: 0, y: -5.4, speed: 0.3 }],
    backPath: [{ x: 0, y: -6.5 }, { x: 10, y: -4 }],
    handoffAfterMs: 0,
    pullers: [],
  },
  {
    // The back's half of a reverse, away from where the receiver will take it.
    id: 'reverseOpen',
    label: 'Reverse (open)',
    scheme: 'zone',
    hole: { x: 6, y: 1 },
    reads: [0],
    qbPath: [{ x: 0.6, y: -5, speed: 0.4 }],
    backPath: [{ x: 1.4, y: -5, speed: 0.9 }, { x: 6, y: -4 }],
    handoffAfterMs: 150,
    pullers: [],
  },
];

export const PB_PLAYS: PbPlayDef[] = [
  { id: 'readOption', label: 'Read option', type: 'run', runId: 'zoneRide', side: 'strong', option: { kind: 'read' } },
  { id: 'rpoGlance', depth: 'short', label: 'RPO glance', type: 'pass', routes: { H: 'in', X: 'hitch', Z: 'hitch' }, qbSlideId: 'hold', fake: null, reads: ['H', 'X', 'Z'], option: { kind: 'rpo', target: 'H' }, optionRunId: 'zoneRide' },
  { id: 'rpoStick', depth: 'short', label: 'RPO stick', type: 'pass', routes: { Y: 'hitch', H: 'flat', Z: 'go' }, qbSlideId: 'hold', fake: null, reads: ['Y', 'H', 'Z'], option: { kind: 'rpo', target: 'Y' }, optionRunId: 'zoneRide' },
  { id: 'jetSweep', label: 'Jet sweep', type: 'run', runId: 'jetSweep', side: 'strong', wide: { slot: 'H', path: [{ x: -2.5, y: -5.4 }, { x: 1.5, y: -5.8 }, { x: 10, y: -3 }] } },
  { id: 'endAround', label: 'End-around', type: 'run', runId: 'endAround', side: 'strong', wide: { slot: 'H', path: [{ x: -5, y: -5.5, speed: 0.7 }, { x: 0, y: -6.6 }, { x: 10, y: -4 }], fakePath: [{ x: 0, y: -4.2, speed: 0.7 }, { x: -4, y: -1 }, { x: -4.5, y: 4 }] } },
  { id: 'reverse', label: 'Reverse', type: 'run', runId: 'reverseOpen', side: 'weak', wide: { slot: 'H', path: [{ x: -6, y: -4.5, speed: 0.7 }, { x: -2, y: -5.5 }, { x: 10, y: -4 }], reverse: 'endAround' } },
  { id: 'rbScreen', depth: 'short', label: 'Back screen', type: 'pass', routes: { X: 'go', Z: 'dig', H: 'seam', Y: 'seam' }, qbSlideId: 'drop', fake: null, reads: ['RB', 'Z'], screen: { target: 'RB', side: 'weak', from: 'ball', path: [{ x: -1.5, y: -4.6, speed: 0.4 }, { x: 5, y: -4, speed: 0.6 }, { x: 11, y: -1, speed: 0.6 }], linemen: [0, 1, 2], releaseMs: 600, leadX: 9, leadY: 1.5, throwMs: 1350 } },
  { id: 'bubbleScreen', depth: 'short', label: 'Bubble screen', type: 'pass', routes: { Z: 'slant', Y: 'seam' }, qbSlideId: 'hold', fake: null, reads: ['H', 'Z'], screen: { target: 'H', side: 'own', from: 'man', path: [{ x: -0.5, y: -1.6 }, { x: 4, y: -1.8 }, { x: 9, y: -0.6, speed: 0.7 }], linemen: [], releaseMs: 300, leadX: 9, leadY: 2, throwMs: 350 } },
  { id: 'tunnelScreen', depth: 'short', label: 'Tunnel screen', type: 'pass', routes: { Z: 'go', Y: 'seam', RB: 'flat' }, qbSlideId: 'hold', fake: null, reads: ['X', 'RB'], screen: { target: 'X', side: 'own', from: 'man', path: [{ x: 0.3, y: 0.6 }, { x: -8, y: -1.4 }, { x: -13, y: 0.5, speed: 0.7 }], linemen: [0, 1], releaseMs: 350, leadX: 13, leadY: 1.5, throwMs: 900 } },
  { id: 'teScreen', depth: 'short', label: 'Tight end screen', type: 'pass', routes: { X: 'dig', Z: 'go', H: 'drag' }, qbSlideId: 'drop', fake: null, reads: ['Y', 'H'], screen: { target: 'Y', side: 'strong', from: 'ball', path: [{ x: 5, y: -1.6, speed: 0.15 }, { x: 9, y: -2.4, speed: 0.7 }, { x: 13, y: -0.8, speed: 0.6 }], linemen: [0, 1, 2], releaseMs: 650, leadX: 12, leadY: 1.5, throwMs: 1350 } },
  { id: 'paPostCross', depth: 'deep', label: 'PA post-cross', type: 'pass', routes: { X: 'post', Z: 'dig', H: 'flat' }, qbSlideId: 'drop', fake: { runId: 'insideZone' }, reads: ['X', 'Z', 'H'], shot: true },
];

export const DEFAULT_NEXT_PB: NextPbConfig = {
  enabled: false,
  entries: PB_PLAYS,
  runs: PB_RUNS,
  farSnap: false,
  option: {
    rideMs: 950,
    lateBackYds: 0.5,
    pullFromMs: 200,
    pullShare: 0.3,
    crash: { read: 0.5, rpo: 0.5 },
    tellMs: 100,
    fooledMs: 2400,
    sitReactMs: 300,
    coverMs: 500,
    coverLeadS: 0.25,
    coverInside: 0.1,
    freezeMs: 2400,
    freezeBreakYds: 4,
    crashLeadS: 0.35,
    noPitchMs: 900,
    sit: { outYds: 1, pastYds: -0.3 },
    drop: { share: 0.6, depthYds: 5 },
    readMs: 650,
    misread: 0.2,
    crashedYds: 1.5,
    crashedOverYds: 0.1,
    onTargetYds: 2,
    onTargetOverYds: 0.6,
    steeredMs: 200,
    keepOutsideYds: 2,
    stalk: { reachYds: 14, gapYds: 1.8 },
  },
  wide: { meshYds: 1.8, carrySpeed: 0.9, lateMs: 2200, reverseY: -4.2, biteSpeed: 0.5, lead: { fromMs: 0, x: 7, y: 1, reachYds: 6 }, force: { jetMs: 450, fooledMs: 1100, edgeYds: 9, pastYds: 0.5, passedYds: 1 } },
  shot: { biteChance: 0.3, perAwareness: 0.35, minChance: 0.1, maxChance: 0.8, seeMs: 250, biteMs: 1100, speed: 0.8, depthYds: 4, capYds: 5, capFloorYds: 19, capInside: 0.1, capLeadS: 0.5 },
  screen: { gapYds: 2.4, reachYds: 16, blockGapYds: 1.6, coveredYds: 2.7 },
};
