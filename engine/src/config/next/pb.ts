import type { PlayDef, ReceiverSlot } from '../plays';
import type { RunPlayDef } from '../run';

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

/** A playbook entry with what the standard book can't say. A run here names one of `NextPbConfig.runs` or `run.plays`. */
export type PbPlayDef = PlayDef & {
  option?: PbOptionSpec;
  /** An RPO's run (a pass entry has no `runId` of its own). */
  optionRunId?: string;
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
];

export const PB_PLAYS: PbPlayDef[] = [
  { id: 'readOption', label: 'Read option', type: 'run', runId: 'zoneRide', side: 'strong', option: { kind: 'read' } },
  { id: 'rpoGlance', depth: 'short', label: 'RPO glance', type: 'pass', routes: { H: 'in', X: 'hitch', Z: 'hitch' }, qbSlideId: 'hold', fake: null, reads: ['H', 'X', 'Z'], option: { kind: 'rpo', target: 'H' }, optionRunId: 'zoneRide' },
  { id: 'rpoStick', depth: 'short', label: 'RPO stick', type: 'pass', routes: { Y: 'hitch', H: 'flat', Z: 'go' }, qbSlideId: 'hold', fake: null, reads: ['Y', 'H', 'Z'], option: { kind: 'rpo', target: 'Y' }, optionRunId: 'zoneRide' },
];

export const DEFAULT_NEXT_PB: NextPbConfig = {
  enabled: false,
  entries: PB_PLAYS,
  runs: PB_RUNS,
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
    keepOutsideYds: 2,
    stalk: { reachYds: 14, gapYds: 1.8 },
  },
};
