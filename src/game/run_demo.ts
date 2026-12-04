/**
 * The run lesson's demo: before you take the ball, the computer runs the drill for you, slowed down, making the right
 * move on each tackler at the right moment, while a ghost stick shows the gesture and a label names it ("Snap toward
 * him as the ring lights: TRUCK"). The moves go in as the same `move` inputs your stick sends, on the tick the
 * timing is right (the tackler this close: the middle of the move's window, by the engine's own `threatOf`), so the
 * demo plays by exactly the rules you then play by. Pure: the screen asks `demoMove` each tick and shows what it says.
 */
import { canMove, threatOf, type MoveKind, type PlayerInput, type PlayState, type ResolvedConfig } from '../../engine/src';

/** The gesture the ghost stick plays for a move: a flick toward the tackler, a flick to one side, or a circle. */
export type DemoGesture = 'up' | 'left' | 'right' | 'circle';

export interface DemoStep {
  move: MoveKind;
  /** Juke side (−1 the carrier's left, +1 his right). */
  dir?: -1 | 1;
  gesture: DemoGesture;
  /** Shown over the field while the move plays. */
  label: string;
}

export interface RunDemoConfig {
  /** The moves, one per tackler in the order they come (repeats from the top if there are more tacklers). */
  steps: DemoStep[];
  /** Where in the move's window it goes: 0 = the window's far edge (early), 1 = its near edge (late); 0.5 the middle. */
  at: number;
  /** The demo's game speed (1 = real time). */
  speed: number;
  /** The label and ghost stick stay up this long after the move, ms of game time (twice that on screen at `speed` 0.5). */
  showMs: number;
  /** Before the demo: the lesson card says this; after it, `yourTurn`. */
  words: { watch: string; yourTurn: string };
}

export const DEFAULT_RUN_DEMO: RunDemoConfig = {
  steps: [
    { move: 'truck', gesture: 'up', label: 'Snap toward him as the ring lights: TRUCK' },
    { move: 'juke', dir: -1, gesture: 'left', label: 'Snap sideways: JUKE' },
    { move: 'spin', gesture: 'circle', label: 'Circle the stick: SPIN' },
    { move: 'juke', dir: 1, gesture: 'right', label: 'Snap sideways: JUKE' },
  ],
  at: 0.5,
  speed: 0.5,
  showMs: 900,
  words: { watch: 'Watch first: one move on each man, as his ring lights', yourTurn: 'Your turn. Beat four men' },
};

export interface DemoMove {
  input: PlayerInput;
  step: DemoStep;
  defenderId: string;
}

/**
 * The demo's move this tick, or null. `done`: the tacklers already moved on (the demo moves once on each). The next
 * step goes when the man who reaches the carrier soonest is inside the step's window at `at` and the carrier can move.
 */
export function demoMove(state: PlayState, config: ResolvedConfig, done: ReadonlySet<string>, demo: RunDemoConfig = DEFAULT_RUN_DEMO): DemoMove | null {
  if (!state.yac || !demo.steps.length) return null;
  const t = threatOf(state, config);
  if (!t || done.has(t.defenderId)) return null;
  const step = demo.steps[done.size % demo.steps.length]!;
  const w = config.moves.moves[step.move]?.window;
  if (!w || !canMove(state, config, step.move)) return null;
  const goAt = w.toMs - (w.toMs - w.fromMs) * demo.at;
  if (t.contactMs > goAt) return null;
  return { input: { type: 'move', move: step.move, ...(step.dir ? { dir: step.dir } : {}) }, step, defenderId: t.defenderId };
}
