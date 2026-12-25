/**
 * The moments and loops that give a man weight (lane MO; presentation only): he plants to cut, brakes to stop, drives out
 * of a start, throws from the platform he is on, and finishes a catch by the sideline or turns upfield with it. 3d_engine's
 * football work set has the clips (kits/football/motion/work.js). Pure: the field steps it, the kit plays it.
 */
import type { PlayerAction, PlayerView, SimEvent, Vec } from '../../../engine/src';
import { isPasser, turnTo, watchOf, type Watch, type WatchView, type Way } from './mo_move';

export interface ActConfig {
  /** A cut: his run turning this fast (rad/s) for `forS`, at a speed in this range (m/s; past it he is off and running, and it ends): the plant plays from `from` s in, at `rate`. */
  plant: { turn: number; forS: number; mps: [number, number]; from: number; rate: number; lastS: number };
  /** A stop: slowing at least this hard (m/s²) for `forS`, from at least `fromMps`, once he is under `underMps`. */
  brake: { decel: number; forS: number; fromMps: number; underMps: number; rate: number; lastS: number };
  /** No second plant or brake for this long after one, s. */
  restS: number;
  /** Driving out: speeding up at least `on` m/s² (kept until under `off`), below `mps`, for `afterS` (one jerk of the sim is no drive); then for at least `holdS`. */
  drive: { on: number; off: number; mps: number; afterS: number; holdS: number };
  /** His speeding up and turning are read over about this long, s (the sim moves in 50 ms steps). */
  readS: number;
  /**
   * A passer slower than `setMps` throws planted: set, or off his back foot when he backs away from the target (past
   * `backDeg`, faster than `stillMps`). Faster, on the run: straight within `aheadDeg`, else across his body or opened up.
   */
  throwing: {
    /** How fast the clip winds up until the ball is away (a person's throw leaves 0.25 s after he asks, the auto QB's at once), and how fast it whips after. */
    windRate: number; whipRate: number;
    /** The ball this far (yd) from where it was when he began is away (it waits there for its launch while he slides on). */
    awayYds: number;
    stillMps: number;
    setMps: number; backDeg: number; aheadDeg: number; lastS: number
  };
  /** A catch this near a sideline (yd), at no more than `tapMps` (m/s; faster he runs through it), is a toe tap; one facing back at the passer under `turnMps` turns upfield; either ends once he runs faster than `endMps`. */
  catching: { sidelineYds: number; tapMps: number; endMps: number; turnMps: number; tapS: number; turnS: number };
  /** The man it is thrown to starts reaching this long (s) before it gets there, on the run over his shoulder past `onRunMps`; the catch then goes on from there. Not for a ball coming down further than `withinYds` from him. */
  reach: { leadS: number; onRunMps: number; lastS: number; withinYds: number; behindYds: number };
  /** A defender this near the ball carrier (yd) and this slow (m/s) chops his feet. */
  chop: { yds: number; mps: number };
  /** Standing, he turns on the spot with small steps, not on fixed feet, from `on` rad/s (read over `readS`) until under `off`, for at least `forS`; not before he has stood `afterS` (at the snap he only squares up). */
  pivot: { on: number; off: number; readS: number; forS: number; afterS: number };
}

export const DEFAULT_ACTS: ActConfig = {
  plant: { turn: 3, forS: 0.07, mps: [2.2, 4.6], from: 0.08, rate: 1.25, lastS: 0.34 },
  brake: { decel: 5, forS: 0.09, fromMps: 3.4, underMps: 3.6, rate: 1.15, lastS: 0.48 },
  restS: 0.7,
  drive: { on: 3, off: 1, mps: 5.5, afterS: 0.07, holdS: 0.2 },
  readS: 0.06,
  throwing: { windRate: 0.42, whipRate: 1.2, awayYds: 0.3, stillMps: 1.3, setMps: 3.2, backDeg: 110, aheadDeg: 40, lastS: 0.8 },
  catching: { sidelineYds: 1.6, tapMps: 4, endMps: 4.6, turnMps: 3.2, tapS: 0.7, turnS: 0.6 },
  // 3d_engine's catch has the hands at the ball 0.2 s in, and the picker's own catch starts there (`catchFrom`).
  reach: { leadS: 0.2, onRunMps: 4, lastS: 0.55, withinYds: 3.5, behindYds: 0.5 },
  chop: { yds: 3.2, mps: 2 },
  pivot: { on: 1, off: 0.3, readS: 0.12, forS: 0.3, afterS: 0.12 },
};

/** A one-shot under way, `t` s into its clip (at its `rate`), with `leftS` s to go: `over`: it goes over a clip the events picked (a throw, a catch); a plant or a brake never does. */
export interface Act { name: string; t: number; leftS: number; rate: number; from: number; over: boolean }

export interface ActState {
  act: Act | null;
  /** The act began this frame: play it from its start. */
  fresh: boolean;
  /** Speed (m/s) and the direction of his run last frame, and how he is changing: m/s² and rad/s (his left +), smoothed. */
  speed: number;
  moving: number | null;
  accel: number;
  turning: number;
  /** How long he has been cutting or stopping, and since the last one, s. */
  cutS: number;
  stopS: number;
  sinceS: number;
  /** The fastest he went lately, m/s (falls away over about a second). */
  peak: number;
  driving: boolean;
  /** How long he has been speeding up enough to drive, and standing, s. */
  driveS: number;
  stillS: number;
  /** The way his body faced last frame, and whether he is turning on the spot. */
  facing: number | null;
  pivotRate: number;
  pivoting: boolean;
  pivotS: number;
  /** Where his last throw went, or the last one thrown to him. */
  aim: Vec | null;
  /** Where the ball was when his throw began; null once it is away (or he throws nothing). */
  ballFrom: Vec | null;
  /** When the ball thrown to him gets there (sim ms), until he reaches for it. */
  dueMs: number | null;
  tick: number;
}

export const newActs = (): ActState => ({ act: null, fresh: false, speed: 0, moving: null, accel: 0, turning: 0, cutS: 0, stopS: 0, sinceS: Infinity, peak: 0, driving: false, driveS: 0, stillS: 0, facing: null, pivotRate: 0, pivoting: false, pivotS: 0, aim: null, ballFrom: null, dueMs: null, tick: -1 });

/** What the field tells it about one man this frame. */
export interface ActInput {
  id: string;
  action: PlayerAction;
  /** m/s and radians (the engine's frame). */
  vel: Vec;
  /** The way his body faces as drawn. */
  facing: number;
  pos: Vec;
  /** The field's width, yd. */
  widthYds: number;
  tick: number;
  /** Sim time as drawn (between ticks), ms. */
  timeMs: number;
  events: readonly SimEvent[];
  /** The ball in the air, on the ground's plane (null: not in the air). */
  ball: Vec | null;
  /** On his feet and in nobody's hands: free to plant or brake. */
  free: boolean;
  way: Way;
}

/** The throw for his platform: how fast he moves, and where the target is off his run (degrees, his left +). */
export function throwFor(speedMps: number, offDeg: number, c: ActConfig['throwing'] = DEFAULT_ACTS.throwing): string {
  if (speedMps < c.setMps) return speedMps > c.stillMps && Math.abs(offDeg) > c.backDeg ? 'throw_back' : 'throw_set';
  return Math.abs(offDeg) <= c.aheadDeg ? 'throw_run' : offDeg > 0 ? 'throw_open' : 'throw_across';
}

const DEG = 180 / Math.PI, HALF = Math.PI / 2;

/** The finish for a catch, or null (the catch clip the event picks). The near sideline decides which toe tap; the middle of the field which way he turns. */
export function catchFor(i: Pick<ActInput, 'pos' | 'facing' | 'widthYds'>, speedMps: number, c: ActConfig['catching'] = DEFAULT_ACTS.catching): string | null {
  const near = Math.min(i.pos.x, i.widthYds - i.pos.x), out = i.pos.x < i.widthYds / 2 ? Math.PI : 0;
  // Only a line at his side: facing it or with his back to it, the clip's reach would go along the field.
  const side = turnTo(i.facing, out);
  if (near <= c.sidelineYds && speedMps <= c.tapMps && Math.abs(Math.abs(side) - HALF) < HALF / 2) return side > 0 ? 'toe_tap_l' : 'toe_tap_r';
  if (speedMps < c.turnMps && Math.sin(i.facing) < -0.5) return turnTo(i.facing, HALF) > 0 ? 'catch_turn_l' : 'catch_turn_r';
  return null;
}

/** One frame of a man's moments. */
export function stepActs(st: ActState, i: ActInput, dtS: number, c: ActConfig = DEFAULT_ACTS): ActState {
  if (!(dtS > 0)) return { ...st, fresh: false };
  const speed = Math.hypot(i.vel.x, i.vel.y), moving = speed > 0.6 ? Math.atan2(i.vel.y, i.vel.x) : null;
  const k = 1 - Math.exp(-dtS / c.readS);
  const accel = st.accel + ((speed - st.speed) / dtS - st.accel) * k;
  const turning = st.turning + ((moving !== null && st.moving !== null ? turnTo(st.moving, moving) / dtS : 0) - st.turning) * k;
  const peak = Math.max(speed, st.peak * Math.exp(-dtS / 1.2));
  // The body turns a little on each of the sim's ticks and rests between them: read over a few, and held, or he would twitch.
  const pivotRate = st.pivotRate + ((st.facing === null ? 0 : Math.abs(turnTo(st.facing, i.facing)) / dtS) - st.pivotRate) * (1 - Math.exp(-dtS / c.pivot.readS));
  const stillS = i.way === 'still' ? st.stillS + dtS : 0, drives = i.way === 'forward' && speed < c.drive.mps && accel > (st.driving ? c.drive.off : c.drive.on), driveS = drives || (st.driving && i.way === 'forward' && st.driveS < c.drive.afterS + c.drive.holdS) ? st.driveS + dtS : 0;
  const pivoting = i.way === 'still' && (st.pivoting ? pivotRate > c.pivot.off || st.pivotS < c.pivot.forS : pivotRate > c.pivot.on && stillS >= c.pivot.afterS);
  const n: ActState = {
    act: st.act && st.act.leftS > dtS ? { ...st.act, t: st.act.t + dtS * st.act.rate, leftS: st.act.leftS - dtS } : null, fresh: false, speed, moving, accel, turning, peak, aim: st.aim, ballFrom: st.ballFrom, dueMs: st.dueMs, tick: i.tick,
    cutS: Math.abs(turning) >= c.plant.turn && speed >= c.plant.mps[0] && speed <= c.plant.mps[1] && i.way === 'forward' ? st.cutS + dtS : 0,
    stopS: accel <= -c.brake.decel && peak >= c.brake.fromMps && speed <= c.brake.underMps && i.way === 'forward' ? st.stopS + dtS : 0,
    sinceS: st.sinceS + dtS,
    facing: i.facing,
    pivotRate, pivoting, pivotS: pivoting === st.pivoting ? st.pivotS + dtS : 0,
    driving: driveS >= c.drive.afterS, driveS, stillS,
  };
  const start = (name: string, leftS: number, rate = 1, from = 0, over = false) => {
    n.act = { name, t: 0, leftS, rate, from, over };
    n.fresh = true;
    n.sinceS = 0;
  };
  const isCatch = (a: Act | null): boolean => !!a?.over && !a.name.startsWith('throw_');
  const finishS = (name: string): number => (name.startsWith('toe') ? c.catching.tapS : c.catching.turnS);
  if (i.tick !== st.tick) {
    for (const e of i.events) {
      if (e.type === 'throw' && i.action === 'throw') {
        const to = Math.atan2(e.target.y - i.pos.y, e.target.x - i.pos.x);
        start(throwFor(speed, moving === null ? 0 : turnTo(moving, to) * DEG, c.throwing), c.throwing.lastS, c.throwing.windRate, 0, true);
        n.aim = e.target;
        // Already on its way (the auto passer's launches at once): nothing to wait for.
        n.ballFrom = i.ball && Math.hypot(i.ball.x - i.pos.x, i.ball.y - i.pos.y) < c.throwing.awayYds ? i.ball : null;
      }
      if (e.type === 'throw') n.dueMs = e.receiverId === i.id ? e.arriveMs : null, n.aim = i.action === 'throw' || e.receiverId === i.id ? e.target : n.aim;
      else if (e.type === 'catch' && e.receiverId === i.id) {
        // Already reaching: the clip runs on through the catch.
        const name = isCatch(n.act) ? null : catchFor(i, speed, c.catching);
        if (name) start(name, finishS(name), 1, 0, true);
        n.dueMs = null;
      } else if (e.type === 'interception' || e.type === 'incomplete') {
        // Not his: whatever he reached for, he stops acting it out.
        n.dueMs = null;
        if (isCatch(n.act)) n.act = null;
      } else if (e.type === 'move' && e.carrierId === i.id && isCatch(n.act)) n.act = null; // his next move is on: the finish is over for good
    }
  }
  if (n.dueMs !== null && i.timeMs >= n.dueMs - c.reach.leadS * 1000) {
    n.dueMs = null;
    if (i.free && n.aim && Math.hypot(n.aim.x - i.pos.x, n.aim.y - i.pos.y) <= c.reach.withinYds) {
      const name = catchFor(i, speed, c.catching);
      // Coming down behind the way he faces: over his shoulder, however slow he is.
      const behind = (n.aim.x - i.pos.x) * Math.cos(i.facing) + (n.aim.y - i.pos.y) * Math.sin(i.facing) < -c.reach.behindYds;
      start(name ?? (behind || speed > c.reach.onRunMps ? 'catch_over' : 'catch'), name ? finishS(name) + c.reach.leadS : c.reach.lastS, 1, 0, true);
    }
  }
  if (n.act && /^(toe_tap|catch_turn)/.test(n.act.name) && speed > c.catching.endMps) n.act = null;
  if (n.act?.name.startsWith('throw_')) {
    if (n.ballFrom && (!i.ball || Math.hypot(i.ball.x - n.ballFrom.x, i.ball.y - n.ballFrom.y) > c.throwing.awayYds)) n.ballFrom = null;
    n.act = { ...n.act, rate: n.ballFrom && n.act.t < THROW_HAND.releaseS ? c.throwing.windRate : c.throwing.whipRate };
  }
  if (n.act?.name.startsWith('plant') && speed > c.plant.mps[1]) n.act = null;
  if (!i.free) {
    if (n.act && !n.act.over) n.act = null;
    n.cutS = n.stopS = 0;
  } else if (!n.act && n.sinceS >= c.restS) {
    if (n.cutS >= c.plant.forS) start(turning > 0 ? 'plant_l' : 'plant_r', c.plant.lastS, c.plant.rate, c.plant.from);
    else if (n.stopS >= c.brake.forS) start('brake', c.brake.lastS, c.brake.rate);
  }
  return n;
}

/**
 * What his body answers to while a throw plays out, over `watchOf`: planted, he stays square to where it went; on the run
 * he runs on, turned toward it, the clip turning his shoulders the rest of the way. Undefined: no throw under way.
 */
export function throwWatch(st: ActState): Watch | undefined {
  const name = st.act?.name;
  if (!name?.startsWith('throw_') || !st.aim) return undefined;
  return { at: st.aim, when: name === 'throw_set' || name === 'throw_back' ? 'square' : 'glance' };
}

/** What the kit is told about a man's moments this frame. `passer`: he has the ball to throw (not a runner yet); `waiting`: a linebacker or a back in his stance before the snap; `settled`: he has stood a moment, not only for the tick before he goes. */
export interface ActShown { act: Act | null; fresh: boolean; driving: boolean; chopping: boolean; pivoting: boolean; passer: boolean; waiting: boolean; settled: boolean }

/** The loops of the work set, by the loop the picker has him in and how he moves. */
const WORK_LOOP: Record<string, Partial<Record<Way, string>>> = {
  run: { still: 'ready', back: 'backpedal_run' },
  idle: { still: 'ready', forward: 'ready' },
  pass_set: { left: 'set_slide_left', right: 'set_slide_right', forward: 'set_step_up' },
};
/** A passer's feet by how he moves in the pocket; going forward he steps up in it, or past this speed (m/s) rolls out at a run. */
const PASSER_LOOP: Record<Way, string> = { still: 'qb_set', back: 'qb_drop', left: 'qb_slide_left', right: 'qb_slide_right', forward: 'qb_step_up' };
const ROLL_MPS = 3;

/** Whether the act goes over what the picker has: a throw over anything, a catch's finish over the catch or a loop, a plant or a brake over a run. */
function goesOver(act: Act, pick: string, loop: boolean): boolean {
  if (act.name.startsWith('throw_')) return true;
  return act.over ? loop || pick.startsWith('catch') : loop && (pick === 'run' || pick === 'carry');
}

/**
 * What he plays: the act under way where it goes over what the picker has (`goesOver`; his own juke or spin always wins),
 * else the loop for how he moves, else what the picker had. `loop`: the picker is on a loop, not a one-shot.
 */
export function workAction(pick: string, s: ActShown, way: Way, o: { loop: boolean; speedMps: number }): string {
  if (s.act && goesOver(s.act, pick, o.loop)) return !s.act.over && pick === 'carry' ? `${s.act.name}_carry` : s.act.name;
  if (!o.loop) return pick;
  if (pick === 'stance2') return s.waiting ? 'ready' : pick;
  if (s.passer && (pick === 'qb_drop' || pick === 'carry')) return way === 'forward' && o.speedMps > ROLL_MPS ? 'qb_roll' : PASSER_LOOP[way];
  if (way === 'forward' && s.driving && (pick === 'run' || pick === 'carry')) return pick === 'run' ? 'drive_out' : 'drive_out_carry';
  if (s.pivoting && way === 'still' && (pick === 'run' || pick === 'idle')) return 'chop_feet';
  if (pick === 'run' && s.chopping && way === 'forward') return 'chop_feet';
  if (pick === 'run' && way === 'still' && !s.settled) return pick;
  return WORK_LOOP[pick]?.[way] ?? pick;
}

/** How high up a man others look at him, yd. */
export const DEFAULT_LOOK_YDS = 1.3;

/**
 * Who or what a man keeps his eyes on: before the snap the ball; in a live play the ball in the air (everyone but the line), else a defender the man
 * who has it, a pass blocker the nearest rusher, a receiver who has stopped his passer. Null: where his clip looks.
 */
export function lookOf(p: Pick<PlayerView, 'id' | 'side' | 'role' | 'action' | 'pos' | 'vel'>, v: WatchView): Vec | 'ball' | null {
  // Before the snap the backs, receivers and linebackers watch the ball; the linemen and the passer keep their stances.
  if (v.phase === 'presnap') return p.role === 'OL' || p.role === 'DL' || p.role === 'QB' ? null : v.ball.pos;
  if (v.phase === 'live' && isPasser(p, v)) return Math.hypot(p.vel.x, p.vel.y) > 3 ? watchOf(p, v)!.at : null;
  if (v.phase !== 'live' || v.ball.carrierId === p.id || p.action === 'engaged' || p.action === 'down' || p.action === 'tackle') return null;
  if (v.ball.status === 'inFlight') return p.role === 'OL' || p.role === 'DL' ? null : 'ball';
  if (p.side === 'offense' && p.action !== 'block' && Math.hypot(p.vel.x, p.vel.y) > 1.5) return null;
  return watchOf(p, v)?.at ?? null;
}

/** Whether the ball is out in both hands: a passer's hold at his chest, or a catch's finish until it is secured (s into the clip: when 3d_engine's hands start for the tuck). */
const IN_HANDS_S: Record<string, number> = { qb_drop: Infinity, qb_set: Infinity, qb_hitch: Infinity, qb_slide_left: Infinity, qb_slide_right: Infinity, qb_step_up: Infinity, qb_roll: Infinity, toe_tap_l: 0.68, toe_tap_r: 0.68, catch_turn_l: 0.3, catch_turn_r: 0.3 };
export const inHands = (action: string, act: Act | null): boolean => (IN_HANDS_S[action] ?? 0) > (act?.name === action ? act.t : 0);

/** The clips let the ball go about this long into a throw (s), and the drawn ball is on its flight this long after: until then it leaves with the hand. */
export const THROW_HAND = { releaseS: 0.1, outS: 0.12 };
/** How much of the drawn ball is still in the thrower's hand, `t` s into his throw: 1 until the release, 0 on its flight. */
export const inThrowHand = (t: number, c = THROW_HAND): number => {
  const k = Math.min(1, Math.max(0, (t - c.releaseS) / c.outS));
  return 1 - k * k * (3 - 2 * k);
};

/** A man's own pace for the loops he waits in (from his id), so eleven of them never sway as one. */
export const swayRate = (id: string): number => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return 0.8 + 0.4 * (h / 997);
};
