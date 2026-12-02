import type { DiskRole } from '../config/disk';
import type { AfterCatch, PathEnd } from '../config/path';
import type { Traits } from '../config/traits';
import type { CoverageType } from '../config/defense';
import type { ContestKind } from '../config/sport';
import type { ThrowStyle } from '../config/qb';
import type { Vec } from '../math/vec';
import type { QbDecision } from '../policies/qbPolicy';

export const PHASES = ['presnap', 'live', 'resolved'] as const;
export type Phase = (typeof PHASES)[number];
export type Side = 'offense' | 'defense';

/** A waypoint in absolute field yards. */
export interface AbsWaypoint {
  x: number;
  y: number;
  /** Fraction of max speed toward this waypoint. */
  speed: number;
  /** Earliest path-elapsed ms the disk may turn toward it (`null` = immediately). */
  breakAtMs: number | null;
}

export type PathKind = 'motion' | 'route' | 'slide';

/** A path being pursued, already resolved to field coordinates. */
export interface ActivePath {
  kind: PathKind;
  defId: string;
  waypoints: AbsWaypoint[];
  /** Next waypoint to reach. `index === waypoints.length` means finished. */
  index: number;
  /** Absolute time the path started, in ms. */
  startMs: number;
  end: PathEnd;
  /** The runner's job after a teammate's catch (from the library entry; `block` by default). */
  afterCatch: AfterCatch;
}

/** A player. */
export interface Stone {
  id: string;
  side: Side;
  role: DiskRole;
  /** Empty in this version; read through `traitsOf` with neutral defaults. */
  traits: Traits;
  pos: Vec;
  vel: Vec;
  /** Formation spot assigned at play creation. */
  home: Vec;
  /** Selected route (offense receivers, pre-snap). */
  routeId: string | null;
  /** Selected motion (offense receivers, pre-snap). */
  motionId: string | null;
  path: ActivePath | null;
  /** Offense only: the disk centre has been past the LOS since the snap. */
  crossedLos: boolean;
  /** Locked in a block with `withId` until `untilMs` (both players carry it). */
  block: { withId: string; untilMs: number } | null;
  /** Defenders: after a missed tackle, slowed and unable to tackle until this time, ms. */
  stunUntilMs: number | null;
  /** Defenders: can't be blocked again until this time (just shed a block), ms. */
  shedUntilMs: number | null;
}

export type BallState =
  | { status: 'held'; carrierId: string }
  | {
      status: 'inFlight';
      from: Vec;
      /** Precomputed target point (the receiver's projected position at arrival). */
      to: Vec;
      targetId: string;
      style: ThrowStyle;
      /** A lateral after a catch (the carry it continues), or `null` for a pass. */
      lateral: (Omit<CarryState, 'carrierId' | 'bestY' | 'bestMs'> & { fromId: string }) | null;
      /** Absolute times, in ms. */
      launchMs: number;
      arriveMs: number;
    }
  | { status: 'dead'; pos: Vec };

export interface Situation {
  down: number;
  /** Yards to gain for a first down. */
  distance: number;
  /** Yards from the LOS to the goal line. */
  yardsToGoal: number;
}

export const END_REASONS = ['throwaway', 'pocketExpired', 'timeout', 'arrival', 'tackle', 'outOfBounds', 'touchdown', 'whistle', 'lateralDropped'] as const;
export type EndReason = (typeof END_REASONS)[number];

export interface PlayResult {
  kind: ContestKind;
  /** Sport-specific outcome id. */
  outcome: string;
  reason: EndReason;
  points: number;
  /** Play-elapsed ms when the play ended. */
  timeMs: number;
  /** Yards gained from the LOS to where the ball is down (0 unless the offense caught it). */
  yards: number;
  /** Of `yards`, how many came after the catch. */
  yacYards: number;
  /** Intended receiver, if the ball was thrown. */
  targetId: string | null;
  /** Disk that won the contest, if any. */
  winnerId: string | null;
  /** The winner's contest probability (1 = uncontested, near 0.5 = a coin flip); `null` when no contest. */
  odds: number | null;
  /** A thrown ball that wasn't caught: how far the intended receiver was from reaching it, in yards (0 = in reach); `null` otherwise. */
  missYds: number | null;
}

/** What one `step` call emitted, in order. Reset at the start of every call. */
export type SimEvent =
  | { type: 'snap'; timeMs: number }
  | { type: 'throw'; receiverId: string; timeMs: number; target: Vec; arriveMs: number; style: ThrowStyle }
  | { type: 'catch'; receiverId: string; timeMs: number; yards: number }
  | { type: 'block'; blockerId: string; defenderId: string; timeMs: number }
  | { type: 'brokenTackle'; defenderId: string; timeMs: number }
  | { type: 'lateral'; fromId: string; toId: string; timeMs: number; arriveMs: number }
  | { type: 'ball_down'; timeMs: number; result: PlayResult };

/** What the defense can see: the offense and the ball at one moment. */
export interface Observation {
  timeMs: number;
  offense: { id: string; pos: Vec; vel: Vec }[];
  ball: BallState;
}

export type Assignment = { type: 'man'; targetId: string } | { type: 'zone'; landmark: Vec };

/** State a defense policy carries between ticks. */
export interface DefenseMemory {
  /** Frozen at the snap; `null` before. */
  assignments: Record<string, Assignment> | null;
  /** The coverage shown pre-snap when it differs from the one played (a disguise); `null` = honest. */
  look: CoverageType | null;
}

export interface QbState {
  /** Selected post-snap slide. */
  slideId: string | null;
  /** Play-elapsed ms of the last evaluation, `null` before the first. */
  lastDecisionMs: number | null;
  /** Openness/value per receiver from the last evaluation. */
  scores: Record<string, number>;
  /** Decision made this tick, if any. */
  decision: QbDecision | null;
}

/** The carry after a catch. */
export interface CarryState {
  carrierId: string;
  catchMs: number;
  catchYards: number;
  targetId: string;
  odds: number | null;
  /** Furthest upfield the current carrier has taken it, and when (the forward-progress whistle; a lateral catch starts it afresh). */
  bestY: number;
  bestMs: number;
}

/** The whole simulation state. Plain JSON: no classes, no functions. */
export interface PlayState {
  tick: number;
  timeMs: number;
  phase: Phase;
  /** RNG state (see `math/rng`). */
  rng: number;
  losY: number;
  situation: Situation;
  snapTimeMs: number | null;
  disks: Stone[];
  ball: BallState;
  qb: QbState;
  result: PlayResult | null;
  /** Recent observations, oldest first, kept for defender reaction delay. */
  observed: Observation[];
  defense: DefenseMemory;
  /** Outcome events from the latest `step` call. */
  events: SimEvent[];
  /** The person's steering for the ball carrier (unit-ish vector; 0,0 = straight upfield). */
  control: Vec;
  /** Set from the catch until the ball is down. */
  yac: CarryState | null;
}

/** Order by id with plain code-unit comparison (the same on every device, unlike `localeCompare`). */
export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** An offense player who runs routes (everyone on offense but the passer). */
export const isReceiver = (d: Stone): boolean => d.side === 'offense' && d.role !== 'QB';
/** The passer. */
export const passerOf = (state: Pick<PlayState, 'disks'>): Stone | undefined => state.disks.find((d) => d.role === 'QB');

/** The passer, while he still holds the ball. */
export const holder = (state: Pick<PlayState, 'disks' | 'ball'>): Stone | null => {
  const qb = passerOf(state);
  return qb && state.ball.status === 'held' && state.ball.carrierId === qb.id ? qb : null;
};

/** A defender (every defender is in the play). */
export const isActiveDefender = (d: Stone): boolean => d.side === 'defense';
