/**
 * Ball-carrier moves on the game screen (the engine plays them: engine/src/sim/moves.ts). The dial steers, and the
 * moves come from the same stick (flicks, a spin, holds: src/game/stick_moves.ts); keys on a PC.
 *
 * - **Phone, off the stick (still works):** flick left / right = juke; draw a quick circle = spin; flick up = stiff-arm, or truck when the
 *   tackler is square in front of you; a long swipe up = hurdle; flick down = protect the ball; a long swipe down =
 *   slide (give yourself up); press and hold = burst. A tap still pitches it (RedZone's lateral).
 * - **Keyboard:** Q / E juke left / right, R spin, W stiff-arm, T truck, Space hurdle, Shift burst, Z protect, C slide.
 *   (A S D F G are the receivers and lateral while you carry; arrows steer.)
 *
 * Pure: no DOM, no clock. Screen px are CSS px with y down; field yards are the offense's frame.
 */
import { canMove, carrierOf, headingOf, threatOf, timingShare, type MoveKind, type PlayState, type PlayerInput, type ResolvedConfig, type Vec } from '../../engine/src';
import type { Sample } from './controls';
import { DEFAULT_STICK, type StickConfig } from './stick_moves';

export interface GestureConfig {
  /** A flick moves at least this far… */
  flickMinPx: number;
  /** …within this long, in ms. */
  flickMaxMs: number;
  /** An up or down flick at least this long is the big move (hurdle, slide), in px. */
  longFlickPx: number;
  /** A flick counts as sideways when its sideways part is at least this many times its up-down part. */
  sidewaysRatio: number;
  /** A circle turns through at least this much (radians)… */
  circleTurnRad: number;
  /** …along a path at least this long, in px, within this long, in ms. */
  circleMinPx: number;
  circleMaxMs: number;
  /** A press held this long without moving (more than the tap slop) is a burst, in ms. */
  holdMs: number;
  /** Flick up trucks instead of stiff-arming when the tackler is this square in front (cosine of his angle off your heading). */
  truckHeadOn: number;
}

export interface MoveControlsConfig {
  /** `KeyboardEvent.key`, lower-case → the move (and juke side, −1 left / +1 right on screen). */
  keys: Record<string, { move: MoveKind; dir?: -1 | 1 }>;
  gestures: GestureConfig;
  /** Moves from the steering stick itself (src/game/stick_moves.ts): flicks, a spin of the stick, holds. */
  stick: StickConfig;
  /** The hint shows for your first this many carries. */
  hintCarries: number;
  hint: { touch: string; keys: string };
  /** The tackler cue: a ring at his feet once a move would land (timing share at least `minShare`), brighter as it's better timed. */
  cue: { minShare: number; color: string; opacity: number };
  /** The word that pops on screen when your move meets its man: by move, if it beat him and if he held you up. */
  callouts: Partial<Record<MoveKind, { beat: string; held: string }>>;
  /** How long the word stays up, in ms. */
  calloutMs: number;
}

export const DEFAULT_MOVE_CONTROLS: MoveControlsConfig = {
  keys: {
    q: { move: 'juke', dir: -1 },
    e: { move: 'juke', dir: 1 },
    r: { move: 'spin' },
    w: { move: 'stiffArm' },
    t: { move: 'truck' },
    ' ': { move: 'hurdle' },
    shift: { move: 'burst' },
    z: { move: 'protect' },
    c: { move: 'slide' },
  },
  gestures: { flickMinPx: 36, flickMaxMs: 320, longFlickPx: 130, sidewaysRatio: 1.2, circleTurnRad: 4.4, circleMinPx: 120, circleMaxMs: 900, holdMs: 320, truckHeadOn: 0.8 },
  stick: DEFAULT_STICK,
  hintCarries: 2,
  hint: { touch: 'Right thumb steers · left thumb flicks moves: the pad shows how', keys: 'Arrows steer · Q E juke · ? for all controls' },
  cue: { minShare: 0.5, color: '#ffb347', opacity: 0.75 },
  callouts: {
    truck: { beat: 'TRUCK!', held: 'Stuffed' },
    stiffArm: { beat: 'Stiff-arm!', held: 'Stuffed' },
    juke: { beat: 'Juked him!', held: 'He stayed home' },
    spin: { beat: 'Spun free!', held: 'Wrapped up' },
    hurdle: { beat: 'Over the top!', held: 'Caught in the air' },
  },
  calloutMs: 900,
};

/** The word for this tick's move by your carrier (`carrierId`): beat or held; nothing for a whiff or a move with no man. */
export function moveCallout(events: readonly PlayState['events'][number][], carrierId: string | null, c: MoveControlsConfig = DEFAULT_MOVE_CONTROLS): { text: string; tone: 'good' | 'bad' } | null {
  for (const e of events) {
    if (e.type !== 'move' || e.carrierId !== carrierId) continue;
    const words = c.callouts[e.move];
    if (!words) continue;
    if (e.outcome === 'beat') return { text: words.beat, tone: 'good' };
    if (e.outcome === 'held') return { text: words.held, tone: 'bad' };
  }
  return null;
}

/** What a finished touch (not on the dial) means while carrying: a move, a tap (the lateral), or nothing. */
export type Gesture = { kind: 'move'; move: MoveKind | 'power'; dir?: -1 | 1 } | { kind: 'tap' } | null;

/** Total signed turning along a path, radians (how far round a circle it went). */
export function pathTurn(samples: readonly Sample[], minStepPx = 4): number {
  const pts: Sample[] = [];
  for (const s of samples) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(s.x - last.x, s.y - last.y) >= minStepPx) pts.push(s);
  }
  let turn = 0;
  for (let i = 2; i < pts.length; i++) {
    const a = pts[i - 2]!;
    const b = pts[i - 1]!;
    const c = pts[i]!;
    const h1 = Math.atan2(b.y - a.y, b.x - a.x);
    const h2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = h2 - h1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    turn += d;
  }
  return turn;
}

/**
 * The part of a touch that moved: from the last sample still within `slopPx` of where the finger came down. A finger
 * resting on the glass until the moment is right, then flicking, is a flick (timed from when it started to move).
 */
export function motionOf(samples: readonly Sample[], slopPx: number): Sample[] {
  const first = samples[0];
  if (!first) return [];
  let from = 0;
  for (let i = 0; i < samples.length; i++) if (Math.hypot(samples[i]!.x - first.x, samples[i]!.y - first.y) <= slopPx) from = i;
  else break;
  return samples.slice(from);
}

/** Classify a touch from its samples (first = finger down, last = finger up). */
export function classifyGesture(samples: readonly Sample[], tapMaxMs: number, tapMaxMovePx: number, g: GestureConfig): Gesture {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last) return null;
  const ms = last.at - first.at;
  let pathPx = 0;
  let farPx = 0;
  for (let i = 1; i < samples.length; i++) {
    pathPx += Math.hypot(samples[i]!.x - samples[i - 1]!.x, samples[i]!.y - samples[i - 1]!.y);
    farPx = Math.max(farPx, Math.hypot(samples[i]!.x - first.x, samples[i]!.y - first.y));
  }
  if (ms <= tapMaxMs && farPx <= tapMaxMovePx) return { kind: 'tap' };
  if (pathPx >= g.circleMinPx && ms <= g.circleMaxMs && Math.abs(pathTurn(samples)) >= g.circleTurnRad) return { kind: 'move', move: 'spin' };
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy);
  if (len < g.flickMinPx || ms > g.flickMaxMs) return null;
  if (Math.abs(dx) >= g.sidewaysRatio * Math.abs(dy)) return { kind: 'move', move: 'juke', dir: dx < 0 ? -1 : 1 };
  if (Math.abs(dy) < Math.abs(dx)) return null;
  // Screen y is down: a flick up is dy < 0.
  if (dy < 0) return len >= g.longFlickPx ? { kind: 'move', move: 'hurdle' } : { kind: 'move', move: 'power' };
  return len >= g.longFlickPx ? { kind: 'move', move: 'slide' } : { kind: 'move', move: 'protect' };
}

/** Flick up: truck a tackler square in front of you, stiff-arm one coming from the side (or nobody: stiff-arm). */
export function powerMove(state: PlayState, config: ResolvedConfig, g: GestureConfig): MoveKind {
  const t = threatOf(state, config);
  return t && t.headOn >= g.truckHeadOn ? 'truck' : 'stiffArm';
}

/**
 * A juke on screen (−1 left, +1 right) as the carrier's own side: the camera sits behind the offense, so screen right is
 * the field's +x, which is his right while he runs upfield and his left if he's running back toward his own goal.
 */
export function jukeSide(screenDir: -1 | 1, heading: Vec): -1 | 1 {
  return heading.y < 0 ? ((-screenDir) as -1 | 1) : screenDir;
}

/** The input for a move picked on screen or by key (`null` when no move can start now). */
export function moveInput(state: PlayState, config: ResolvedConfig, pick: { move: MoveKind | 'power'; dir?: -1 | 1 }, g: GestureConfig): PlayerInput | null {
  const move = pick.move === 'power' ? powerMove(state, config, g) : pick.move;
  if (!canMove(state, config, move)) return null;
  const c = carrierOf(state);
  if (move === 'juke' && c) return { type: 'move', move, dir: jukeSide(pick.dir ?? 1, headingOf(c)) };
  return { type: 'move', move };
}

/** The tackler a move would work on now, and how well a move against him would be timed (best of the moves that need one, 0–1). */
export function moveCue(state: PlayState, config: ResolvedConfig): { defenderId: string; share: number } | null {
  if (!canMove(state, config)) return null;
  const t = threatOf(state, config);
  if (!t) return null;
  let share = 0;
  for (const spec of Object.values(config.moves.moves)) if (spec.window) share = Math.max(share, timingShare(t.contactMs, spec.window));
  return { defenderId: t.defenderId, share };
}

/** The carrier's move for the renderer: which, how far through (0–1), juke side, and whether it beat his man. */
export interface MoveShown {
  carrierId: string;
  kind: MoveKind;
  dir: -1 | 0 | 1;
  t: number;
  beat: boolean;
}

export function moveShown(state: PlayState, simMs: number): MoveShown | null {
  const m = state.moves;
  const a = m?.active;
  if (!m || !a || state.yac?.carrierId !== m.carrierId) return null;
  const span = Math.max(1, a.untilMs - a.startMs);
  const t = (simMs - a.startMs) / span;
  if (t < 0 || t > 1) return null;
  return { carrierId: m.carrierId, kind: a.kind, dir: a.dir, t, beat: a.outcome === 'beat' };
}
