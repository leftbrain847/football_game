/**
 * How a man is drawn moving (lane MO; presentation only, the sim never reads it). The engine turns every disk to its
 * velocity, so a defender giving ground was drawn running away with his back to the ball. Here each man has a way of
 * moving (forward, a backpedal, a shuffle to his left or right) picked from where he goes against what he watches, and
 * his body faces the way that gait's feet carry him, so the feet always match the ground. Pure: state in, state out.
 */
import type { PlayerView, Vec } from '../../../engine/src';

/** The way he moves over the ground, against the way his body faces (`still`: he stands). */
export type Way = 'still' | 'forward' | 'back' | 'left' | 'right';

export interface MoveDrawConfig {
  /** He takes up a backpedal or a shuffle at or under `inMps` (m/s) and turns and runs from `outMps` up. */
  inMps: number;
  outMps: number;
  /** …but a backpedal under way holds up to here (3d_engine's `backpedal_run` lengthens its stride). */
  backOutMps: number;
  /** Moving within this angle (degrees) of what he watches he runs at it; past `backDeg` he backs away from it; between, he shuffles. */
  forwardDeg: number;
  backDeg: number;
  /** An angle has to pass its limit by this much (degrees) to change the way he already moves. */
  holdDeg: number;
  /** He keeps a way at least this long, s (steps, not a flicker). */
  dwellS: number;
  /** Backing up or sliding, his body may face this far (degrees) off the line his feet run on, to stay on what he watches. */
  giveDeg: number;
  /** Under this speed (m/s) he stands: he squares up to what he watches. */
  standMps: number;
  /** How fast his body turns (rad/s): running it follows the sim's turn, changing his way it is a hip turn, standing it is easy. */
  turn: { run: number; way: number; stand: number };
  /** Under this speed (m/s) the direction he moves in is noise: the lean keeps the last one. */
  leanMinMps: number;
}

export const DEFAULT_MOVE_DRAW: MoveDrawConfig = {
  // 3d_engine's backpedal is 2.5 m/s and its shuffle 2.9 at their own pace: past about 3.6 the feet would patter.
  inMps: 3.4, outMps: 4.2, backOutMps: 5,
  forwardDeg: 55, backDeg: 125, holdDeg: 12, giveDeg: 25,
  dwellS: 0.25,
  standMps: 0.45,
  turn: { run: 16, way: 10, stand: 5 },
  leanMinMps: 0.6,
};

export interface MoveDrawState {
  way: Way;
  /** How long he has moved this way, s. */
  forS: number;
  /** The way his body is drawn facing (radians, the engine's frame). */
  facing: number;
  /** The heading his lean reads (radians, turning left is up): the way he moves, not the way he faces, so a hip turn isn't a cut. */
  leanTo: number;
  /** The direction he moved in when `leanTo` last changed. */
  moving: number | null;
}

export const newMoveDraw = (facing: number): MoveDrawState => ({ way: 'forward', forS: Infinity, facing, leanTo: 0, moving: null });

/**
 * What he watches, and when his body answers to it: `moving` while he moves too (a defender, a lineman in his pass set, a
 * passer letting it go), `stopped` only once he has stopped (a receiver), `square` whatever his feet do (a planted throw),
 * `glance` he runs on, turned toward it as far as his feet allow (a throw on the run).
 */
export interface Watch { at: Vec; when: 'moving' | 'stopped' | 'square' | 'glance' }

/** Shortest turn from `a` to `b`, radians. */
export const turnTo = (a: number, b: number): number => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
};
const DEG = 180 / Math.PI;

/** The way he moves: his velocity's angle off what he watches, with the limits held (`holdDeg`) for the way he has. */
export function wayOf(was: Way, speedMps: number, moving: number, watching: number, c: MoveDrawConfig = DEFAULT_MOVE_DRAW): Way {
  if (speedMps > (was === 'forward' || was === 'still' ? c.inMps : was === 'back' ? c.backOutMps : c.outMps)) return 'forward';
  const off = turnTo(watching, moving) * DEG, a = Math.abs(off);
  const front = c.forwardDeg + (was === 'forward' ? c.holdDeg : -c.holdDeg), back = c.backDeg + (was === 'back' ? -c.holdDeg : c.holdDeg);
  if (a <= front) return 'forward';
  if (a >= back) return 'back';
  // The side he moves to as he looks at it.
  return off > 0 ? 'left' : 'right';
}

/** Which way his body faces, moving in direction `moving` this way (the engine's frame: +90° from his facing is his left). */
export const facingFor = (way: Way, moving: number): number =>
  way === 'forward' || way === 'still' ? moving : way === 'back' ? moving + Math.PI : way === 'left' ? moving - Math.PI / 2 : moving + Math.PI / 2;

const slew = (from: number, to: number, max: number): number => {
  const d = turnTo(from, to);
  return from + Math.max(-max, Math.min(max, d));
};

/**
 * One frame. `vel`: the velocity he is drawn moving at (m/s); `ahead`: the facing the engine has for him; `watch`: what
 * he watches (null: nothing, he runs as the engine turns him).
 */
export function stepMoveDraw(st: MoveDrawState, i: { pos: Vec; vel: Vec; ahead: number; watch: Watch | null }, dtS: number, c: MoveDrawConfig = DEFAULT_MOVE_DRAW): MoveDrawState {
  const speed = Math.hypot(i.vel.x, i.vel.y), moving = Math.atan2(i.vel.y, i.vel.x);
  const to = i.watch ? Math.atan2(i.watch.at.y - i.pos.y, i.watch.at.x - i.pos.x) : null;
  // The lean: how far the way he moves has turned, on his own side (backing up, a turn to its left is his right).
  let { leanTo, moving: lastMoving } = st;
  if (speed < c.leanMinMps) lastMoving = null;
  else {
    if (lastMoving !== null && (st.way === 'forward' || st.way === 'still' || st.way === 'back')) leanTo += turnTo(lastMoving, moving) * (st.way === 'back' ? -1 : 1);
    lastMoving = moving;
  }
  const rest = { leanTo, moving: lastMoving };
  // Nothing to watch: the sim's own facing (a passer's stays downfield, a runner's is his run).
  if (!i.watch) return { ...rest, way: 'forward', forS: st.forS + dtS, facing: slew(st.facing, i.ahead, c.turn.run * dtS) };
  if (i.watch.when === 'square' && to !== null) return { ...rest, way: 'still', forS: 0, facing: slew(st.facing, to, c.turn.way * dtS) };
  if (speed < c.standMps) return { ...rest, way: 'still', forS: st.way === 'still' ? st.forS + dtS : 0, facing: slew(st.facing, to ?? i.ahead, c.turn.stand * dtS) };
  let way: Way = i.watch.when === 'moving' && to !== null ? wayOf(st.way, speed, moving, to, c) : 'forward';
  // Steps, not a flicker; but nobody keeps a backpedal past the speed it can be run at.
  if (way !== st.way && st.way !== 'still' && st.forS < c.dwellS && speed <= (st.way === 'back' ? c.backOutMps : c.outMps)) way = st.way;
  const forS = way === st.way ? st.forS + dtS : 0;
  // Backing up or sliding, he keeps his chest on what he watches as far as his feet allow.
  const feet = facingFor(way, moving), give = c.giveDeg / DEG;
  const target = (way === 'forward' && i.watch.when !== 'glance') || to === null ? feet : feet + Math.max(-give, Math.min(give, turnTo(feet, to)));
  // Right after a change his hips turn; from then on he follows his run as fast as the sim turns him.
  const rate = forS < Math.PI / c.turn.way ? c.turn.way : c.turn.run;
  return { ...rest, way, forS, facing: slew(st.facing, target, rate * dtS) };
}

/**
 * 3d_engine's loop for each way of moving, by the loop `pickMotion` has him in: a runner's, and a lineman's in his pass
 * set (kick back, slide across, step up). Any other loop, and every one-shot, keeps its own feet.
 */
export const WAY_ACTION: Record<string, Record<Way, string>> = {
  run: { still: 'run', forward: 'run', back: 'backpedal', left: 'shuffle_left', right: 'shuffle_right' },
  pass_set: { still: 'pass_set', forward: 'block_drive', back: 'pass_set', left: 'shuffle_left', right: 'shuffle_right' },
};
export const movedAction = (action: string, way: Way | undefined): string => (way && WAY_ACTION[action]?.[way]) || action;

/** What the view needs to say what each man watches. */
export interface WatchView {
  phase: string;
  playType: 'run' | 'pass';
  /** Someone is running with the ball. */
  carry: boolean;
  ball: { status: string; carrierId: string | null; pos: Vec; to?: Vec | null };
  players: readonly Pick<PlayerView, 'id' | 'side' | 'role' | 'action' | 'pos'>[];
}

/** He has the ball to throw: the QB on a pass, not a runner yet. */
export const isPasser = (p: Pick<PlayerView, 'id' | 'role'>, v: WatchView): boolean => p.role === 'QB' && v.playType === 'pass' && !v.carry && v.ball.status === 'held' && v.ball.carrierId === p.id;
/** How far downfield (yd) a passer's eyes are: straight ahead, wherever he slides to. */
const DOWNFIELD_YDS = 25;

/** A lineman in his pass set squares up to the nearest rusher this close (yd), else straight downfield. */
export const SET_WATCH_YDS = 6;

/**
 * What a man watches on a live play: the passer the field ahead of him; a defender the ball (the man who has it, or the ball in the air); a passer letting it
 * go, where it goes; a lineman in his pass set the nearest rusher; a receiver his passer, once he has stopped. A
 * runner with the ball, and anyone locked in a block, on the ground or in a tackle: nothing.
 */
export function watchOf(p: WatchView['players'][number], v: WatchView): Watch | null {
  if (v.phase !== 'live') return null;
  if (isPasser(p, v)) return { at: { x: p.pos.x, y: p.pos.y + DOWNFIELD_YDS }, when: 'moving' };
  if (v.ball.carrierId === p.id) return null;
  if (p.action === 'throw') return Math.hypot(v.ball.pos.x - p.pos.x, v.ball.pos.y - p.pos.y) > 0.3 ? { at: v.ball.pos, when: 'moving' } : null;
  if (p.action === 'block' && v.playType === 'pass') {
    let at: Vec = { x: p.pos.x, y: p.pos.y + SET_WATCH_YDS }, best = SET_WATCH_YDS;
    for (const d of v.players) {
      const far = d.side === p.side ? Infinity : Math.hypot(d.pos.x - p.pos.x, d.pos.y - p.pos.y);
      if (far < best && d.pos.y > p.pos.y - 1) { best = far; at = d.pos; }
    }
    return { at, when: 'moving' };
  }
  if (p.action !== 'run' && p.action !== 'idle') return null;
  const has = v.ball.carrierId ? v.players.find((x) => x.id === v.ball.carrierId) : undefined;
  const at = has?.pos ?? v.ball.pos;
  if (p.side === 'defense') return { at, when: 'moving' };
  return v.playType === 'pass' && has?.side !== 'defense' ? { at, when: 'stopped' } : null;
}
