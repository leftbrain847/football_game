/**
 * The demo throws (J, 2026-12-05: "it's not obvious that throws should start by dragging backwards from the qb. Maybe
 * show some demo throws and highlight where to put your thumb and pull back from?"). Before the first throw lesson's
 * first try the field holds still (the receiver settled, his dot glowing) and a ghost thumb throws a few times: a ring
 * on the QB where the thumb goes down, the pull back away from the dot (the real slingshot: `pullFor` is the exact pull
 * `slingSpot` turns into that dot), the let go, the ball to the dot. After it, the same ghost thumb (no ball, no words)
 * keeps showing the gesture on the live play until the first attempt. Pure: the timeline and the geometry; the screen
 * draws it (src/client/game/screen.ts, hud.ts).
 */
import type { Vec } from '../../engine/src';
import { slingSpot, type TouchConfig } from './controls';

export type DemoPhase = 'place' | 'pull' | 'hold' | 'fly' | 'rest';

export interface ThrowDemoConfig {
  /** Demo throws before the first try (0: none). */
  loops: number;
  /** Sim time into the lesson's snap when the field holds for the demo (the hitch has settled and his dot glows), ms. */
  atMs: number;
  /** Each throw's beats, ms: the thumb lands on the ring, pulls back, settles (a touch ball), the ball flies, a rest. */
  phases: Record<DemoPhase, number>;
  /** The ring on the QB where the thumb goes down, px. */
  ringPx: number;
  /** How high the ghost ball arcs at mid-flight, px. */
  arcPx: number;
  /** The thumb starts on the QB unless that's this close to the dial (a touch there grabs the dial: a scramble), px past its grab radius. */
  dialClearPx: number;
  words: { place: string; pull: string; release: string; skip: string; skipKeys: string };
  /**
   * With the flick (src/game/flick_throw.ts, the default throw control): the same demo as a flick. The thumb lands on
   * the throw stick (on the QB), flicks quickly to the dot and lifts there (no hold: a thumb that stops before it lifts
   * throws slow).
   */
  flick: { phases: Record<DemoPhase, number>; words: { place: string; pull: string; release: string } };
  /** With tap to throw (the default, src/game/tap_throw.ts): the flick's beats, its own words. */
  tap: { words: { place: string; pull: string; release: string } };
}

export const DEFAULT_THROW_DEMO: ThrowDemoConfig = {
  loops: 3,
  atMs: 1500,
  phases: { place: 650, pull: 850, hold: 350, fly: 650, rest: 500 },
  ringPx: 26,
  arcPx: 40,
  dialClearPx: 24,
  words: {
    place: 'Start on the QB',
    pull: 'Pull back, away from your target',
    release: 'Let go to throw',
    skip: 'Tap to skip',
    skipKeys: 'Press Enter to skip',
  },
  flick: {
    phases: { place: 650, pull: 260, hold: 0, fly: 650, rest: 700 },
    words: { place: 'Start on the throw stick', pull: 'Flick quickly toward your target', release: 'Lift = aim. Faster = harder' },
  },
  /** Tap to throw: the ghost thumb goes straight to the dot (the flick's beats) and taps it. */
  tap: {
    words: { place: 'Find the glowing dot', pull: 'Tap the dot', release: 'Tap to throw. Hold for a bullet' },
  },
};

/** The demo as the throw control plays it: the slingshot's as it is, the flick's beats and words. */
export function demoFor(c: ThrowDemoConfig, control: 'tap' | 'flick' | 'sling'): ThrowDemoConfig {
  if (control === 'tap') return { ...c, phases: c.flick.phases, words: { ...c.words, ...c.tap.words } };
  return control === 'flick' ? { ...c, phases: c.flick.phases, words: { ...c.words, ...c.flick.words } } : c;
}

/** The flick's ghost: the thumb `k` (0..1) of the way from `start` to the dot on screen; it aims where it is. */
export function flickGhost(start: Vec, dotAt: Vec, k: number): Vec {
  return { x: start.x + (dotAt.x - start.x) * k, y: start.y + (dotAt.y - start.y) * k };
}

const ORDER: readonly DemoPhase[] = ['place', 'pull', 'hold', 'fly', 'rest'];

/** One demo throw, ms. */
export const demoThrowMs = (c: ThrowDemoConfig): number => ORDER.reduce((s, p) => s + c.phases[p], 0);
/** The whole demo, ms. */
export const demoLengthMs = (c: ThrowDemoConfig): number => c.loops * demoThrowMs(c);

export interface DemoFrame {
  /** Which throw (0-based). */
  loop: number;
  phase: DemoPhase;
  /** How much of the pull the thumb has made, 0-1 (eased). */
  pull: number;
  /** The ball's way to the dot, 0-1, while it flies; else null. */
  ball: number | null;
  /** The thumb is down (on the ring or pulling). */
  down: boolean;
  /** The words for this beat. */
  caption: string;
  /** Past the last throw. */
  done: boolean;
}

const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The demo at `ms` from its start. `loop`: false for the live ghost, which repeats the throw for as long as it shows. */
export function demoFrame(ms: number, c: ThrowDemoConfig, loop = false): DemoFrame {
  const one = demoThrowMs(c);
  const done = !loop && ms >= c.loops * one;
  const t = done ? one - 1e-9 : ((ms % one) + one) % one;
  const n = done ? Math.max(0, c.loops - 1) : Math.floor(Math.max(0, ms) / one);
  let at = 0;
  let phase: DemoPhase = 'rest';
  let into = 0;
  for (const p of ORDER) {
    if (t < at + c.phases[p]) {
      phase = p;
      into = (t - at) / Math.max(1, c.phases[p]);
      break;
    }
    at += c.phases[p];
  }
  const pull = phase === 'place' ? 0 : phase === 'pull' ? ease(into) : phase === 'hold' ? 1 : 0;
  const ball = phase === 'fly' ? ease(into) : null;
  const caption = phase === 'place' ? c.words.place : phase === 'pull' || phase === 'hold' ? c.words.pull : c.words.release;
  return { loop: n, phase, pull, ball, down: phase === 'place' || phase === 'pull' || phase === 'hold', caption, done };
}

/** A pull of `fraction` (0-1) of the full pull: the inverse of `pullYards` for `yds` (null past a full pull). */
export function pullFraction(yds: number, t: TouchConfig): number | null {
  const c = t.sling.curve;
  if (yds <= 0 || yds > c.maxYds) return null;
  return c.dead + (1 - c.dead) * Math.pow(yds / c.maxYds, 1 / c.exponent);
}

/**
 * The pull (screen px from where the thumb lands) that throws from `qb` to `target` (field yards, the offense's frame):
 * the exact gesture `slingSpot` turns into that spot, so the ghost thumb draws what a real thumb must do. Null when the
 * spot is out of a full pull's reach.
 */
export function pullFor(qb: Vec, target: Vec, t: TouchConfig): Vec | null {
  const dx = target.x - qb.x, dy = target.y - qb.y;
  const yds = Math.hypot(dx, dy);
  const f = pullFraction(yds, t);
  if (f === null) return null;
  const len = f * t.sling.fullPullPx;
  // slingSpot: x = qb.x − (pull.x / len)·yds, y = qb.y + (pull.y / len)·yds.
  return { x: (-dx / yds) * len, y: (dy / yds) * len };
}

/** Where the ghost thumb goes down: on the QB, unless that's on the dial (a touch there would scramble): then just above its reach. */
export function demoStart(qb: Vec, dial: Vec | null, grabPx: number, c: Pick<ThrowDemoConfig, 'dialClearPx'>): Vec {
  if (!dial) return qb;
  const reach = grabPx + c.dialClearPx;
  const dx = qb.x - dial.x, dy = qb.y - dial.y;
  if (Math.hypot(dx, dy) >= reach) return qb;
  // Straight up from the dial's centre by its reach at the QB's side (above it, where the field is).
  const side = Math.abs(dx) < 1e-6 ? 0 : dx;
  const up = Math.sqrt(Math.max(0, reach * reach - side * side));
  return { x: qb.x, y: dial.y - up };
}

/** Where the demo's pull lands the ball (the screen's aim shadow): `slingSpot` itself, so the shadow is the real one. */
export function demoAim(qb: Vec, pull: Vec, share: number, t: TouchConfig): Vec | null {
  return slingSpot(qb, { x: pull.x * share, y: pull.y * share }, t);
}

/** The ghost ball between the QB and the dot (screen px), `k` of the way, lifted on an arc. */
export function ballAt(from: Vec, to: Vec, k: number, arcPx: number): Vec {
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k - arcPx * 4 * k * (1 - k) };
}
