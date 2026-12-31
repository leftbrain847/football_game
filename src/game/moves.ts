/**
 * Ball-carrier moves on the game screen (the engine plays them: engine/src/sim/moves.ts). The left thumb steers on the
 * dial; the right flicks a move anywhere off it, read when the finger lifts (J, 2026-12-05):
 *
 * - ← → juke that way; ↑ truck; ↖ ↗ stiff-arm with that arm; ↓ protect the ball; ↙ ↘ spin that way;
 *   ↑ and back down = hurdle; ↓ and back up = slide (give yourself up). How far a flick goes doesn't matter.
 * - He always runs at his full speed: a thumb resting off the dial does nothing (J, 2026-12-05). A tap on PITCH,
 *   in the d-pad's middle, pitches it (`pitch_pad.ts`). A quick circle still spins (the old way), its way by the way round.
 * - **Keyboard:** Q / E juke left / right, R spin, W stiff-arm, T truck, Space hurdle, Z protect, C slide. (A S D F G
 *   are the receivers and lateral while you carry; arrows steer.)
 *
 * The stick's own flicks still work too (src/game/stick_moves.ts). Pure: no DOM, no clock. Screen px are CSS px with
 * y down; field yards are the offense's frame.
 */
import { canMove, carrierOf, headingOf, threatOf, timingShare, hopShare, type MoveKind, type PlayState, type PlayerInput, type ResolvedConfig, type Vec } from '../../engine/src';
import type { Sample } from './controls';
import { DEFAULT_STICK, type StickConfig } from './stick_moves';
import { DEFAULT_CAMERA_DIAL, screenToField } from './camera_dial';

export interface GestureConfig {
  /** A flick goes at least this far out from where the finger started moving… */
  flickMinPx: number;
  /** …within this long, in ms. */
  flickMaxMs: number;
  /** Straight (← → ↑ ↓) when the flick's main part is at least this many times its other part; between, a diagonal. */
  axisRatio: number;
  /** Out and back (hurdle, slide): the finger came back at least this share of the way from its farthest point… */
  backShare: number;
  /** …all within this long, in ms. */
  backMaxMs: number;
  /** A circle turns through at least this much (radians)… */
  circleTurnRad: number;
  /** …along a path at least this long, in px, within this long, in ms. */
  circleMinPx: number;
  circleMaxMs: number;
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
  /** How long the word stays up at full, in ms; it comes in and fades out around that (`DEFAULT_HUD_FADE.pop`, src/game/hud_fade.ts). */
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
    z: { move: 'protect' },
    c: { move: 'slide' },
  },
  gestures: { flickMinPx: 36, flickMaxMs: 320, axisRatio: 2, backShare: 0.5, backMaxMs: 520, circleTurnRad: 4.4, circleMinPx: 120, circleMaxMs: 900 },
  stick: DEFAULT_STICK,
  hintCarries: 2,
  hint: { touch: 'Left thumb steers · right thumb flicks moves: the pad shows how', keys: 'Arrows steer · Q E juke · ? for all controls' },
  cue: { minShare: 0.5, color: '#ffb347', opacity: 0.75 },
  callouts: {
    truck: { beat: 'TRUCK!', held: 'Stuffed' },
    stiffArm: { beat: 'Stiff-arm!', held: 'Stuffed' },
    juke: { beat: 'Juked him!', held: 'He stayed home' },
    spin: { beat: 'Spun free!', held: 'Wrapped up' },
    hurdle: { beat: 'Over the top!', held: 'Caught in the air' },
  },
  calloutMs: 1400,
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

/** What a finished touch (not on the dial) means while carrying: a move (`dir` −1 / +1 the screen side), a tap (the lateral), or nothing. */
export type Gesture = { kind: 'move'; move: MoveKind; dir?: -1 | 1 } | { kind: 'tap' } | null;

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

/** The eight ways a flick goes (screen terms): the four straight ones and the four diagonals. */
export type FlickDir = 'left' | 'right' | 'up' | 'down' | 'upLeft' | 'upRight' | 'downLeft' | 'downRight';

/** Which of the eight ways a flick of `dx`, `dy` (screen px, y down) goes: straight when one part is `axisRatio` times the other. */
export function flickDir(dx: number, dy: number, g: Pick<GestureConfig, 'axisRatio'>): FlickDir {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax >= g.axisRatio * ay) return dx < 0 ? 'left' : 'right';
  if (ay >= g.axisRatio * ax) return dy < 0 ? 'up' : 'down';
  return dy < 0 ? (dx < 0 ? 'upLeft' : 'upRight') : dx < 0 ? 'downLeft' : 'downRight';
}

/** The move each way asks for as a plain flick (`dir`: the screen side). */
export const FLICK_MOVES: Readonly<Record<FlickDir, { move: MoveKind; dir?: -1 | 1 }>> = {
  left: { move: 'juke', dir: -1 },
  right: { move: 'juke', dir: 1 },
  up: { move: 'truck' },
  down: { move: 'protect' },
  upLeft: { move: 'stiffArm', dir: -1 },
  upRight: { move: 'stiffArm', dir: 1 },
  downLeft: { move: 'spin', dir: -1 },
  downRight: { move: 'spin', dir: 1 },
};
/** Out and back: ↑ and back down hurdles, ↓ and back up slides; any other way out and back is its plain flick. */
export const BACK_MOVES: Readonly<Partial<Record<FlickDir, MoveKind>>> = { up: 'hurdle', down: 'slide' };

/**
 * Classify a touch from its samples (first = finger down, last = finger up). A flick's way is read from where it
 * started to its farthest point; one that came back at least `backShare` of the way is out and back (↑ hurdle, ↓
 * slide). How far past `flickMinPx` it went never matters.
 */
export function classifyGesture(samples: readonly Sample[], tapMaxMs: number, tapMaxMovePx: number, g: GestureConfig): Gesture {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last) return null;
  const ms = last.at - first.at;
  let pathPx = 0;
  let peak = first;
  let farPx = 0;
  for (let i = 1; i < samples.length; i++) {
    const p = samples[i]!;
    pathPx += Math.hypot(p.x - samples[i - 1]!.x, p.y - samples[i - 1]!.y);
    const d = Math.hypot(p.x - first.x, p.y - first.y);
    if (d > farPx) {
      farPx = d;
      peak = p;
    }
  }
  if (ms <= tapMaxMs && farPx <= tapMaxMovePx) return { kind: 'tap' };
  if (pathPx >= g.circleMinPx && ms <= g.circleMaxMs) {
    const turn = pathTurn(samples);
    // Screen y is down: clockwise on screen is a positive turn, a spin to the right.
    if (Math.abs(turn) >= g.circleTurnRad) return { kind: 'move', move: 'spin', dir: turn > 0 ? 1 : -1 };
  }
  if (farPx < g.flickMinPx) return null;
  const way = flickDir(peak.x - first.x, peak.y - first.y, g);
  const back = Math.hypot(last.x - peak.x, last.y - peak.y) >= g.backShare * farPx;
  if (ms > (back ? g.backMaxMs : g.flickMaxMs)) return null;
  const bounce = back ? BACK_MOVES[way] : undefined;
  if (bounce) return { kind: 'move', move: bounce };
  return { kind: 'move', ...FLICK_MOVES[way] };
}

/**
 * A side on screen (−1 left, +1 right: a juke's way, a stiff-arm's arm, a spin's way) as the carrier's own side, from
 * his heading as the screen shows it (`headingOnScreen`; square behind the offense that is his field heading): his
 * right while he runs up the screen, his left while he runs down it.
 */
export function jukeSide(screenDir: -1 | 1, heading: Vec): -1 | 1 {
  return heading.y < 0 ? ((-screenDir) as -1 | 1) : screenDir;
}

/**
 * The carrier's heading as the screen shows it, with the camera turned `yawDeg` by the camera dial (the field shows
 * turned that way, clockwise for positive): the field heading turned back by the yaw. Square (|yaw| under
 * `squareDeg`), the heading itself, so `jukeSide` reads exactly as before.
 */
export function headingOnScreen(heading: Vec, yawDeg: number, squareDeg: number = DEFAULT_CAMERA_DIAL.squareDeg): Vec {
  if (Math.abs(yawDeg) < squareDeg) return heading;
  return screenToField(heading, -yawDeg, { ...DEFAULT_CAMERA_DIAL, squareDeg });
}

/** The moves besides the juke that take a side on screen when one was picked: the stiff-arm's arm, the spin's way. */
const SIDED: readonly MoveKind[] = ['stiffArm', 'spin'];

/** A live loose ball to go for (`next.bl`). */
export const looseLive = (state: Pick<PlayState, 'loose' | 'phase'>): boolean => state.phase === 'live' && !!state.loose && !state.loose.recovery;

/** The input for a move picked on screen or by key (`null` when no move can start now). */
export function moveInput(state: PlayState, config: ResolvedConfig, pick: { move: MoveKind; dir?: -1 | 1 }, yawDeg = 0): PlayerInput | null {
  const move = pick.move;
  // Your fumble is loose (`next.bl`): any arm sends your nearest man for it.
  if (state.loose) return looseLive(state) ? { type: 'move', move } : null;
  if (!canMove(state, config, move)) return null;
  const c = carrierOf(state);
  // The side picked on screen is read against the runner as the screen shows him (the camera dial's turn, `yawDeg`).
  if (move === 'juke' && c) return { type: 'move', move, dir: jukeSide(pick.dir ?? 1, headingOnScreen(headingOf(c), yawDeg)) };
  if (SIDED.includes(move) && c && pick.dir) return { type: 'move', move, dir: jukeSide(pick.dir, headingOnScreen(headingOf(c), yawDeg)) };
  return { type: 'move', move };
}

/**
 * The tackler a move would work on now, and how well one against him would be timed (0–1): each move that needs a man
 * (`moves`) and the best of them (`share`, what the ring shows). With `moves.contact` a juke counts only the share of
 * its hop he would have made when the man arrives, as the engine does (`hopShare`): with him 0.15 s away it is about
 * half a juke, while a spin or a truck is still on time.
 */
export function moveCue(state: PlayState, config: ResolvedConfig): { defenderId: string; share: number; moves: Partial<Record<MoveKind, number>> } | null {
  if (!canMove(state, config)) return null;
  const t = threatOf(state, config);
  if (!t) return null;
  const moves: Partial<Record<MoveKind, number>> = {};
  for (const [kind, spec] of Object.entries(config.moves.moves) as [MoveKind, (typeof config.moves.moves)[MoveKind]][]) {
    if (spec.window) moves[kind] = timingShare(t.contactMs, spec.window) * (config.moves.contact.enabled ? hopShare(spec, t.contactMs) : 1);
  }
  return { defenderId: t.defenderId, share: Math.max(0, ...Object.values(moves)), moves };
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
