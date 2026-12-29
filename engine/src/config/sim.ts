/** Fixed-timestep simulation parameters. */
export interface SimConfig {
  /** Length of one engine tick in ms. */
  tickMs: number;
  /** When true, a disk keeps its pre-snap motion velocity as its route begins. */
  motionCarriesMomentum: boolean;
  /** Fraction of normal velocity kept when bouncing off a sideline or end line (0–1). */
  boundaryRestitution: number;
  /** Fraction of backward velocity kept when an offense disk hits the LOS from downfield (0 = dead stop). */
  losWallRestitution: number;
  /** How long the passer may have the ball, from the snap, in ms: then the play is dead. A ball in the air or a carry goes on, to `playCapMs` (sim/timeUp.ts) at the latest. */
  maxPlayDurationMs: number;
  /** Time from snap until the QB is forced to get rid of the ball, in ms: a backstop (the pass rush is the real clock). */
  pocketTimerMs: number;
  /** A waypoint counts as reached when the disk centre is within this many yards. */
  arriveRadiusYds: number;
  /** Lowest fraction of target speed a disk slows to when cutting 90° or more (0–1). */
  cutSpeedFloor: number;
  /** Pre-snap clearance between a disk's edge and the LOS, in yards (half the neutral zone). */
  losGapYds: number;
  /** Speeds below this (yd/s) count as at rest: the disk may face any direction instantly. */
  restSpeedEpsilon: number;
  /**
   * A plant and drive (a seek with `plant`: defenders in coverage before the catch): reversing, he brakes along his
   * line at `brakeFactor` × his acceleration, and once he's down to `freeTurnFraction` of his top speed he turns at
   * once. A real plant from a sprint takes most of a second. (Without it a disk curves round at its turn rate:
   * quicker, but swinging yards off his line, so a defender bailing with a vertical ends up wide of the dig.)
   */
  plant: { brakeFactor: number; freeTurnFraction: number };
  /** Momentum on a turn (`TurnCostConfig`): off = a disk keeps all its speed through a turn (bar `cutSpeedFloor`'s target). */
  turnCost: TurnCostConfig;
  /** Tiring on a long run (`FatigueConfig`). */
  fatigue: FatigueConfig;
}

/**
 * Fatigue in a snap (J, 2026-12-06, a UAT knob): every player counts the yards he runs at `fullShare` or more of his
 * top speed this snap (`Stone.fullRunYds`); once the ball is carried, past `freeYds` his top speed falls `perYd` ×
 * `strength` a yard, at most `maxLoss` (strength × the loss is held to it). Each snap starts fresh. `strength` 0 (the
 * default): nothing is counted, nothing changes.
 */
export interface FatigueConfig {
  strength: number;
  fullShare: number;
  freeYds: number;
  perYd: number;
  maxLoss: number;
}

/**
 * Momentum on a turn (J, 2026-12-06: "momentum should matter; agility and acceleration should carry it").
 * Each tick a moving disk loses `perRad` × the angle he turned that tick (radians) × his speed × `refTurnRate` / his
 * turn rate (agility: a better turn rate loses less for the same angle), on top of what `accel` already takes; his
 * whole slowdown in a tick is never more than `brakeFactor` × his acceleration (a clone of accel: a quicker man
 * brakes harder too, and gets back to speed sooner). With `carrierPlant`, the man with the ball after the catch or
 * handoff (person-driven and engine-run alike) plants and drives on a cut of more than 90° (`plant`), as a
 * defender in coverage does. `enabled: false` is the old behaviour exactly.
 */
export interface TurnCostConfig {
  enabled: boolean;
  /** Share of speed lost per radian turned by a man of `refTurnRate`. */
  perRad: number;
  /** The turn rate (rad/s) that loses exactly `perRad`; a man turning faster loses less, slower more. */
  refTurnRate: number;
  /** Most speed lost in a tick, turn and acceleration together, as a multiple of his acceleration × the tick. */
  brakeFactor: number;
  /** The ball carrier plants and drives on a cut of more than 90° (`plant`). */
  carrierPlant: boolean;
  /** Who pays it: `carrier` = only the man with the ball after the catch or handoff; `all` = every player. */
  who: 'carrier' | 'all';
}

export const DEFAULT_SIM: SimConfig = {
  tickMs: 50,
  motionCarriesMomentum: true,
  boundaryRestitution: 0.6,
  losWallRestitution: 0,
  maxPlayDurationMs: 8000,
  pocketTimerMs: 5000,
  arriveRadiusYds: 0.5,
  cutSpeedFloor: 0.35,
  losGapYds: 0.25,
  restSpeedEpsilon: 0.05,
  plant: { brakeFactor: 1.5, freeTurnFraction: 0.3 },
  fatigue: { strength: 0, fullShare: 0.85, freeYds: 20, perYd: 0.006, maxLoss: 0.25 },
  turnCost: { enabled: false, perRad: 0.15, refTurnRate: 4, brakeFactor: 1.5, carrierPlant: true, who: 'all' },
};
