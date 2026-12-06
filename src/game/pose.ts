/**
 * Body poses for the players, from the engine's view (action, speed): joint angles a figure eases toward. Pure, so
 * the stand-in figures and later the real 3d_engine gear can share it. Angles in radians about each joint's own x
 * axis (a model faces +z): negative swings a limb forward, positive back; `lean` tips the torso forward.
 */
import type { DiskRole, MoveKind, PlayerAction } from '../../engine/src';

export interface Pose {
  /** Torso tipped forward from upright. */
  lean: number;
  hipL: number;
  hipR: number;
  kneeL: number;
  kneeR: number;
  shL: number;
  shR: number;
  elL: number;
  elR: number;
  /** Arms out to the side (both). */
  spread: number;
  /** How far the body sinks (crouch), in metres. */
  drop: number;
  /** Lying down: 0 standing - 1 flat on the ground, face down. */
  down: number;
}

export interface PoseInput {
  action: PlayerAction;
  role: DiskRole;
  /** Ground speed, in metres per second. */
  speedMps: number;
  /** Run cycle phase, radians (advanced by distance covered). */
  phase: number;
  /** Has the ball tucked (the carrier). */
  carrying: boolean;
  /** The carrier's move under way (src/game/moves.ts `moveShown`): which, juke side, how far through (0–1). */
  move?: MoveMotion | null;
}

export interface MoveMotion {
  kind: MoveKind;
  dir: -1 | 0 | 1;
  t: number;
}

/** What a move does to the whole body, on top of the joints: a sideways lean (radians, + to his right), a turn about his own axis (radians) and a lift off the turf (metres). */
export interface MoveFlair {
  roll: number;
  twirl: number;
  lift: number;
}

export interface MoveLook {
  /** Juke: the lean into the cut. */
  jukeRoll: number;
  /** Hurdle: how high he gets, metres. */
  hurdleLiftM: number;
  /** Truck and burst: extra forward lean. */
  truckLean: number;
  burstLean: number;
}

export const DEFAULT_MOVE_LOOK: MoveLook = { jukeRoll: 0.38, hurdleLiftM: 0.65, truckLean: 0.45, burstLean: 0.18 };

/** Up and back down over a move (0 at the ends, 1 in the middle). */
const arc = (t: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
/** Ease in and out, 0 → 1. */
const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** The whole-body part of a move: lean, spin, lift. */
export function moveFlair(m: MoveMotion | null | undefined, c: MoveLook = DEFAULT_MOVE_LOOK): MoveFlair {
  if (!m) return { roll: 0, twirl: 0, lift: 0 };
  switch (m.kind) {
    case 'juke':
      return { roll: m.dir * c.jukeRoll * arc(m.t), twirl: m.dir * -0.35 * arc(m.t), lift: 0 };
    case 'spin':
      return { roll: 0, twirl: -2 * Math.PI * smooth(m.t), lift: 0 };
    case 'hurdle':
      return { roll: 0, twirl: 0, lift: c.hurdleLiftM * arc(m.t) };
    default:
      return { roll: 0, twirl: 0, lift: 0 };
  }
}

/** The joints of a move, laid over the carry pose. */
function movePose(p: Pose, m: MoveMotion, c: MoveLook): Pose {
  const a = arc(m.t);
  switch (m.kind) {
    case 'stiffArm':
      // The arm asked for punches straight out (his right: `dir` +1, the ball tucked in the left); else the free (left) arm.
      if (m.dir > 0) return { ...p, shR: -1.55 * a + p.shR * (1 - a), elR: -0.05 * a + p.elR * (1 - a), shL: -0.35, elL: -1.9, spread: 0.05 };
      return { ...p, shL: -1.55 * a + p.shL * (1 - a), elL: -0.05 * a + p.elL * (1 - a), spread: 0.05 };
    case 'truck':
      return { ...p, lean: p.lean + c.truckLean * a, drop: p.drop + 0.12 * a, shL: -0.9, elL: -1.6 };
    case 'hurdle':
      return { ...p, hipL: -1.3 * a, hipR: -0.6 * a, kneeL: 0.4 + 1.2 * a, kneeR: 0.4 + 1.6 * a, lean: p.lean + 0.2 * a };
    case 'burst':
      return { ...p, lean: p.lean + c.burstLean };
    case 'protect':
      // Both arms wrapped over the ball.
      return { ...p, shL: -0.7, elL: -2.1, shR: -0.5, elR: -2.0, spread: 0.02, lean: p.lean + 0.1 };
    case 'slide':
      return { ...p, lean: -0.5 * a, hipL: -1.3 * a, hipR: -1.0 * a, kneeL: 0.2, kneeR: 0.5, drop: 0.55 * a };
    case 'spin':
      return { ...p, shL: -0.6, elL: -1.2, spread: 0.3 };
    case 'juke':
      return { ...p, drop: p.drop + 0.1 * a };
  }
}

export interface PoseConfig {
  /** A full stride (two steps) covers this far, in metres. */
  strideM: number;
  /** At this speed the stride swings fully, in m/s. */
  fullSwingMps: number;
  swing: { hip: number; knee: number; arm: number };
  /** Forward lean at full speed. */
  runLean: number;
  /** How fast joints ease to a new pose (fraction of the gap left after one second; smaller = snappier). */
  lagPerS: number;
}

export const DEFAULT_POSE: PoseConfig = {
  strideM: 2.6,
  fullSwingMps: 7,
  swing: { hip: 0.8, knee: 1.1, arm: 0.75 },
  runLean: 0.32,
  lagPerS: 0.0005,
};

export const STAND: Pose = { lean: 0.04, hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, shL: 0.05, shR: 0.05, elL: -0.25, elR: -0.25, spread: 0.12, drop: 0, down: 0 };

const LINE_ROLES: readonly DiskRole[] = ['OL', 'DL'];

/** The run cycle at a speed: legs and arms swing opposite, knees fold on the back swing. */
function stride(p: PoseInput, c: PoseConfig): Pose {
  const a = Math.min(1, p.speedMps / c.fullSwingMps);
  const s = Math.sin(p.phase);
  const k = (x: number) => Math.max(0, x);
  return {
    lean: 0.06 + c.runLean * a,
    hipL: -c.swing.hip * a * s,
    hipR: c.swing.hip * a * s,
    kneeL: 0.15 + c.swing.knee * a * k(Math.sin(p.phase + 1.2)),
    kneeR: 0.15 + c.swing.knee * a * k(-Math.sin(p.phase + 1.2)),
    shL: c.swing.arm * a * s,
    shR: -c.swing.arm * a * s,
    elL: -0.6 - 0.6 * a,
    elR: -0.6 - 0.6 * a,
    spread: 0.1,
    drop: 0.04 * a,
    down: 0,
  };
}

/** The pose a player's action and speed call for this frame. */
export function bodyPose(p: PoseInput, c: PoseConfig = DEFAULT_POSE): Pose {
  switch (p.action) {
    case 'stance':
      if (LINE_ROLES.includes(p.role)) return { lean: 1.05, hipL: -1.25, hipR: -0.9, kneeL: 1.5, kneeR: 1.2, shL: -0.25, shR: -0.95, elL: -0.2, elR: 0, spread: 0.1, drop: 0.42, down: 0 };
      if (p.role === 'QB') return { ...STAND, lean: 0.12, kneeL: 0.25, kneeR: 0.25, hipL: -0.15, hipR: -0.15, shL: -0.6, shR: -0.6, elL: -1.1, elR: -1.1, drop: 0.06 };
      return { lean: 0.42, hipL: -0.55, hipR: -0.2, kneeL: 0.75, kneeR: 0.5, shL: -0.1, shR: -0.1, elL: -0.7, elR: -0.7, spread: 0.15, drop: 0.18, down: 0 };
    case 'engaged':
    case 'block': {
      const churn = p.action === 'engaged' ? 0.25 : 0.6;
      const s = Math.sin(p.phase);
      return { lean: 0.55, hipL: -0.6 - churn * s, hipR: -0.6 + churn * s, kneeL: 0.9, kneeR: 0.9, shL: -1.35, shR: -1.35, elL: -0.35, elR: -0.35, spread: 0.05, drop: 0.2, down: 0 };
    }
    case 'throw':
      return { ...STAND, lean: 0.25, hipL: -0.5, hipR: 0.3, kneeL: 0.3, kneeR: 0.2, shL: -0.9, shR: -2.6, elL: -0.6, elR: -0.3, drop: 0.04 };
    case 'catch':
      return { ...stride(p, c), shL: -2.2, shR: -2.2, elL: -0.3, elR: -0.3, spread: 0.2 };
    case 'tackle':
      return { lean: 1.25, hipL: 0.35, hipR: 0.15, kneeL: 0.2, kneeR: 0.35, shL: -2.6, shR: -2.4, elL: -0.2, elR: -0.2, spread: 0.25, drop: 0.55, down: 0.55 };
    case 'down':
      return { lean: 0.2, hipL: 0.15, hipR: -0.1, kneeL: 0.35, kneeR: 0.6, shL: -2.4, shR: -1.8, elL: -0.4, elR: -0.6, spread: 0.3, drop: 0, down: 1 };
    case 'carry': {
      const r = stride(p, c);
      // Ball tucked under the right arm: that arm stays folded and still.
      const tucked = p.carrying ? { ...r, shR: -0.35, elR: -1.9 } : r;
      return p.move ? movePose(tucked, p.move, DEFAULT_MOVE_LOOK) : tucked;
    }
    case 'run':
      return stride(p, c);
    case 'idle':
      return p.speedMps > 0.4 ? stride(p, c) : STAND;
  }
}

/** Advance the run cycle by the distance covered. */
export const nextPhase = (phase: number, distM: number, c: PoseConfig = DEFAULT_POSE): number => (phase + (distM / c.strideM) * 2 * Math.PI) % (2 * Math.PI * 1000);

const KEYS: (keyof Pose)[] = ['lean', 'hipL', 'hipR', 'kneeL', 'kneeR', 'shL', 'shR', 'elL', 'elR', 'spread', 'drop', 'down'];

/** Ease every joint toward the target over `dtS` seconds (frame-rate independent). */
export function easePose(from: Pose, to: Pose, dtS: number, c: PoseConfig = DEFAULT_POSE): Pose {
  const keep = Math.pow(c.lagPerS, Math.max(0, dtS));
  const out = { ...from };
  for (const k of KEYS) out[k] = to[k] + (from[k] - to[k]) * keep;
  return out;
}
