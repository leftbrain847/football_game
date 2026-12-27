import type { ResolvedConfig } from '../config/game';
import { throwErrorRadius, type ThrowStyle } from '../config/qb';
import { nextFloat } from '../math/rng';
import { clamp, distance, type Vec } from '../math/vec';
import { trajectory, type Trajectory } from './advanceDisk';
import { endPlay } from './endPlay';
import { holder, isReceiver, type PlayState, type Stone } from './state';
import { ratingFactor } from './ratings';
import { pressureOn } from './trenches';
import { closerHurry } from './next/st_stars';
import * as det from '../math/det';
import { battedBy } from './height';
import { throwBody, type ThrowBody } from './next/qb_body';
import { handsBat, handsOn } from './next/ol_hands';
import { placeBall } from './next/qb_placement';
import { sizedBat } from './next/bz_size';
import { flightTimeFactor, rangeYds, speedRangeYds, spiralScatter, windShare } from './flight';
import { duBat } from './next/du_ball';

export interface Aim {
  target: Vec;
  /** Release + flight time, a whole number of ticks. */
  ticks: number;
}

const ticksOf = (ms: number, config: ResolvedConfig) => Math.ceil(ms / config.sim.tickMs);

/** Ball-speed multiplier from the passer's throw power. */
export const armOf = (qb: Stone, config: ResolvedConfig): number => ratingFactor(qb, 'throwPower', config.ratings.effects.throwPower, config.ratings);

/** Throw-error divisor from the passer's accuracy. */
export const touchOf = (qb: Stone, config: ResolvedConfig): number => ratingFactor(qb, 'throwAccuracy', config.ratings.effects.throwAccuracy, config.ratings);

/**
 * How much of his ball speed a throw toward `to` keeps (`qb.pocket.throwSpeed`): 1 unless a person is moving him;
 * on the move, less for his speed and less again for throwing back against the way he runs.
 */
export function movingSpeedShare(state: Pick<PlayState, 'qb'>, qb: Pick<Stone, 'pos' | 'vel'>, to: Vec, config: ResolvedConfig): number {
  if (!state.qb.move) return 1;
  const T = config.qb.pocket.throwSpeed;
  const speed = det.hypot(qb.vel.x, qb.vel.y);
  if (speed < config.sim.restSpeedEpsilon) return 1;
  const dx = to.x - qb.pos.x, dy = to.y - qb.pos.y;
  const d = det.hypot(dx, dy);
  const back = d > 0 ? Math.max(0, -(qb.vel.x * dx + qb.vel.y * dy) / (speed * d)) : 0;
  return Math.max(T.minShare, 1 - speed * (T.perYdPerS + T.acrossBodyPerYdPerS * back));
}

/**
 * A person's own ball speed (the `speedYdsPerS` on a throw input), in yd/s: held to his arm's top (`qb.inputSpeed`:
 * `ballSpeed` × arm × `topFactor`) and to at least `minYdsPerS` (the arm's top wins if lower). `undefined` when none
 * was asked (absent, not a finite number, 0 or less): the throw keeps the engine's own speed for its style. Infinity
 * counts as none too: a JSON log can't hold it (it reads back as null), so what's logged is what's played; send the
 * arm's top (`armTopSpeed`) for a full-power throw.
 */
export function inputBallSpeed(qb: Stone, speedYdsPerS: number | undefined, config: ResolvedConfig): number | undefined {
  if (speedYdsPerS === undefined || !Number.isFinite(speedYdsPerS) || !(speedYdsPerS > 0)) return undefined;
  return Math.min(armTopSpeed(qb, config), Math.max(config.qb.inputSpeed.minYdsPerS, speedYdsPerS));
}

/** The fastest a person can throw (`qb.inputSpeed`): `ballSpeed` × his arm × `topFactor`, in yd/s. */
export const armTopSpeed = (qb: Stone, config: ResolvedConfig): number => config.qb.ballSpeed * armOf(qb, config) * config.qb.inputSpeed.topFactor;

/**
 * Ticks from now until the ball would reach `p` (release delay included); `state` with a person moving the QB slows it (`movingSpeedShare`).
 * `speed`: a person's ball speed (`inputBallSpeed`) in place of `ballSpeed` × arm × the style's factor.
 */
function ticksTo(qb: Stone, p: Vec, config: ResolvedConfig, style: ThrowStyle, state?: Pick<PlayState, 'qb'>, speed?: number): number {
  const d = distance(qb.pos, p);
  const moving = state ? movingSpeedShare(state, qb, p, config) : 1;
  const flightS = (d / ((speed ?? config.qb.ballSpeed * armOf(qb, config) * config.qb.throwStyles[style].speedFactor) * moving)) * flightTimeFactor(d, config.qb.flight);
  return ticksOf(config.qb.releaseMs, config) + Math.max(1, Math.ceil((flightS * 1000) / config.sim.tickMs));
}

/** Fixed point of "where will it be when the ball gets there": aim at `at(ticks)`, re-time, repeat. */
function solveAim(qb: Stone, from: Vec, at: (ticks: number) => Vec, config: ResolvedConfig, style: ThrowStyle, state?: Pick<PlayState, 'qb'>, speed?: number): Aim {
  let ticks = ticksTo(qb, from, config, style, state, speed);
  let target = at(ticks);
  for (let i = 1; i < config.qb.projectionIterations; i++) {
    ticks = ticksTo(qb, target, config, style, state, speed);
    target = at(ticks);
  }
  return { target, ticks };
}

/** The receiver's own future (pass one in to share it between several questions about the same receiver). */
const futureOf = (r: Stone, state: PlayState, config: ResolvedConfig, traj?: Trajectory): Trajectory => traj ?? trajectory(r, config, state.losY, state.timeMs);

/**
 * Where the receiver will be when a ball thrown now gets there. Exact: re-runs
 * the receiver's own route physics, breaks included. The one aim everyone
 * uses: the catch dots, a keyboard throw, a release snapped to a dot, and the
 * automatic QB. `speed`: a person's ball speed (`inputBallSpeed`); absent, the style's own.
 */
export function aimAt(qb: Stone, r: Stone, state: PlayState, config: ResolvedConfig, style: ThrowStyle = config.qb.defaultThrowStyle, traj?: Trajectory, speed?: number): Aim {
  const future = futureOf(r, state, config, traj);
  return solveAim(qb, r.pos, (t) => future.at(t).pos, config, style, state, speed);
}

/**
 * Ms until the receiver reaches its next break (a waypoint with more route
 * after it), or `null` when no break is ahead. Looks at most `horizonMs` ahead.
 */
export function msToBreak(r: Stone, state: PlayState, config: ResolvedConfig, horizonMs: number, traj?: Trajectory): number | null {
  const path = r.path;
  if (!path || path.index >= path.waypoints.length - 1) return null;
  const future = futureOf(r, state, config, traj);
  for (let i = 0; i * config.sim.tickMs <= horizonMs; i++) {
    if ((future.at(i).path?.index ?? 0) > path.index) return i * config.sim.tickMs;
  }
  return null;
}

/** How much wider his miss is for throwing on the move (`qb.accuracy.onTheMove`): 1 standing still. */
export function movingErrorFactor(qb: Pick<Stone, 'pos' | 'vel'>, aim: Vec, config: ResolvedConfig): number {
  const m = config.qb.accuracy.onTheMove;
  const speed = det.hypot(qb.vel.x, qb.vel.y);
  if (!m || speed < config.sim.restSpeedEpsilon) return 1;
  const dx = aim.x - qb.pos.x;
  const dy = aim.y - qb.pos.y;
  const d = det.hypot(dx, dy);
  const back = d > 0 ? Math.max(0, -(qb.vel.x * dx + qb.vel.y * dy) / (speed * d)) : 0;
  return 1 + speed * (m.perYdPerS + m.acrossBodyPerYdPerS * back);
}

/**
 * Where an aimed ball actually lands: uniform in a disc that grows with
 * distance and the style's error, shrinks with accuracy, and grows when a
 * free rusher is in the passer's face (`pressure`) or he throws on the move. `speed`: the ball's speed out of his hand
 * when a person set it (yd/s), for the wind's time aloft; absent, `qb.ballSpeed`. `body`: what his body does to it
 * (`next.qb`), in place of `movingErrorFactor`. `rushed`: a closer bearing down on him (`next.st`), 1 for none.
 */
export function scatter(qb: Stone, aim: Vec, rng: number, config: ResolvedConfig, style: ThrowStyle = config.qb.defaultThrowStyle, pressure = false, speed?: number, body?: ThrowBody, rushed = 1): { to: Vec; rng: number; /** Where it lands in still air, when a wind moved it. */ still?: Vec } {
  const radius =
    throwErrorRadius(distance(qb.pos, aim), config.qb.accuracy, touchOf(qb, config)) *
    config.qb.throwStyles[style].errorFactor *
    (pressure ? config.qb.pressure.errorFactor : 1) *
    (body ? body.factor : movingErrorFactor(qb, aim, config)) *
    spiralScatter(config.qb.flight) *
    rushed;
  const angle = nextFloat(rng);
  const reach = nextFloat(angle.state);
  const r = radius * Math.sqrt(reach.value);
  const theta = angle.value * 2 * Math.PI;
  const mid = body ? { x: aim.x + body.lean.x * radius, y: aim.y + body.lean.y * radius } : aim;
  const to = { x: mid.x + r * det.cos(theta), y: mid.y + r * det.sin(theta) };
  const wind = config.qb.wind;
  return wind && wind.speedYdsPerS > 0 ? { ...windBlown(qb, to, reach.state, config, wind, speed), still: to } : { to, rng: reach.state };
}

/** Where the wind carries a ball meant for `to` (a gust roll only when gusts are on). Kept on the field's scale. */
function windBlown(qb: Stone, to: Vec, rng: number, config: ResolvedConfig, wind: NonNullable<ResolvedConfig['qb']['wind']>, speed?: number): { to: Vec; rng: number } {
  const d = distance(qb.pos, to);
  const flightS = (d / Math.max(1e-3, speed ?? config.qb.ballSpeed)) * flightTimeFactor(d, config.qb.flight);
  let gust = 1, next = rng;
  if (wind.gustShare > 0) { const g = nextFloat(rng); gust = 1 + wind.gustShare * (2 * g.value - 1); next = g.state; }
  const push = Math.min(config.sport.field.lengthYds, wind.speedYdsPerS * wind.pushShare * flightS * gust * windShare(config.qb.flight));
  const a = (wind.towardDeg * Math.PI) / 180;
  // 0° is downfield (+y), 90° is to the offense's right (+x).
  return { to: { x: to.x + push * det.sin(a), y: to.y + push * det.cos(a) }, rng: next };
}

/** Where a ball meant for `to` comes down: no further than his range, on the same line, and inside the sidelines. */
function landing(qb: Stone, to: Vec, range: number, config: ResolvedConfig): Vec {
  const far = distance(qb.pos, to);
  const reached = far > range ? { x: qb.pos.x + ((to.x - qb.pos.x) * range) / far, y: qb.pos.y + ((to.y - qb.pos.y) * range) / far } : to;
  return { x: clamp(reached.x, 0, config.sport.field.widthYds), y: reached.y };
}

/** The QB lets it go toward `aim` on `targetId` (after any release delay). No-op unless the QB holds the ball. */
export function launch(
  state: PlayState,
  targetId: string,
  aim: Vec,
  totalMs: number,
  config: ResolvedConfig,
  style: ThrowStyle = config.qb.defaultThrowStyle,
  /** Ms until it leaves his hand (default `qb.releaseMs`; 0 after an auto QB's windup). */
  releaseMs: number = ticksOf(config.qb.releaseMs, config) * config.sim.tickMs,
  /**
   * A person's ball speed (`inputBallSpeed`), slowed on the move as his flight was (`movingSpeedShare`): it sets the
   * wind's time aloft and his range (`speedRangeYds`); a ball that comes down short arrives when it gets there.
   */
  speed?: number,
  /** A person's throw to a spot: he aimed off the catch dots he sees (`next.qb.placement`). */
  offDots = false,
): PlayState {
  const qb = holder(state);
  if (!qb) return state;
  const placed = placeBall(state, qb, aim, totalMs, offDots ? (r) => aimAt(qb, r, state, config).target : null, config);
  if (placed) {
    aim = placed.aim;
    targetId = placed.place.receiverId;
  }
  const flySpeed = speed === undefined ? undefined : speed * movingSpeedShare(state, qb, aim, config);
  const body = config.next.qb.enabled ? throwBody(state, qb, aim, releaseMs, config) : undefined;
  const aimed = scatter(qb, aim, state.rng, config, style, pressureOn(state, config), flySpeed, body, config.next.st.enabled ? closerHurry(state, qb, config) : 1);
  const { rng } = aimed;
  // Gravity (`qb.flight`): past the arm's longest throw the ball comes down short, on the same line. A person's own
  // speed has its own range (as v²/g: a soft ball falls short even at the standard gravity).
  const arm = armOf(qb, config);
  const range = flySpeed === undefined ? rangeYds(arm, config.qb.flight) : speedRangeYds(arm, flySpeed, armTopSpeed(qb, config), config.qb.inputSpeed.rangePower, config.qb.flight);
  const far = distance(qb.pos, aimed.to);
  const short = far > range;
  const reached = short ? { x: qb.pos.x + ((aimed.to.x - qb.pos.x) * range) / far, y: qb.pos.y + ((aimed.to.y - qb.pos.y) * range) / far } : aimed.to;
  // The scatter never carries the target past a sideline (the aim was held inside it).
  const to = { x: clamp(reached.x, 0, config.sport.field.widthYds), y: reached.y };
  // Where the same throw lands in still air (the same arm and sideline), kept for the weather's mark only.
  const stillAt = aimed.still ? landing(qb, aimed.still, range, config) : undefined;
  const arriveMs = state.timeMs + (short && speed !== undefined ? Math.min(totalMs, ticksTo(qb, to, config, style, state, speed) * config.sim.tickMs) : totalMs);
  const flown: PlayState = {
    ...state,
    rng,
    ball: { status: 'inFlight', from: { ...qb.pos }, to, targetId, style, lateral: null, launchMs: state.timeMs + releaseMs, arriveMs, ...(placed ? { place: placed.place } : {}) },
    events: [...state.events, { type: 'throw', receiverId: targetId, timeMs: state.timeMs, target: to, arriveMs, style, ...(body ? { platform: body.platform } : {}) }],
    ...(stillAt ? { wx: { ...state.wx, still: { to, at: stillAt } } } : {}),
  };
  // A man far taller than the passer bats it down (`next.bz`, off by default); a try that misses has spent its roll.
  const tall = sizedBat(flown, qb, to, config);
  if (tall.id) return endPlay({ ...flown, rng: tall.rng }, 'tipped', 'arrival', config, { targetId });
  const thrown = tall.rng === flown.rng ? flown : { ...flown, rng: tall.rng };
  // Height (`body.height.bat`, off by default): a tall defender at the line in the lane can bat it down.
  const bat = battedBy(thrown, qb, to, config);
  if (bat.id) return endPlay({ ...thrown, rng: bat.rng }, 'tipped', 'arrival', config, { targetId });
  // Raised hands at the line: the engine's rushers' (`next.ol.hands`), then your own man's (`next.du`).
  const past = handsBat(handsOn(config) ? { ...thrown, rng: bat.rng } : thrown, qb, to, targetId, speed === undefined ? 1 : speed / (config.qb.ballSpeed * arm), config);
  return past.phase === 'resolved' ? past : duBat(past, qb, to, targetId, config);
}

/**
 * A person's throw to `receiverId`, led to where his route takes him (`aimAt`). Ignored unless the QB holds the ball and it's a receiver.
 * `speedYdsPerS`: his own ball speed (`inputBallSpeed`); absent, the engine's for the style.
 */
export function throwTo(state: PlayState, receiverId: string, config: ResolvedConfig, style: ThrowStyle = config.qb.defaultThrowStyle, speedYdsPerS?: number): PlayState {
  const qb = holder(state);
  const r = state.disks.find((d) => d.id === receiverId);
  if (!qb || !r || !isReceiver(r)) return state;
  const speed = inputBallSpeed(qb, speedYdsPerS, config);
  const aim = aimAt(qb, r, state, config, style, undefined, speed);
  const totalMs = aim.ticks * config.sim.tickMs;
  const thrown = launch(state, receiverId, aim.target, totalMs, config, style, undefined, speed);
  return { ...thrown, qb: { ...thrown.qb, decision: { type: 'throw', targetId: receiverId, target: aim.target, flightMs: flownMs(thrown, state, totalMs, speed) } } };
}

/**
 * A person's throw to a spot on the field (no receiver named): the ball flies
 * there and whoever gets to it plays it. The receiver nearest the spot is the
 * nominal target (for the record). Ignored unless the QB holds the ball. `speedYdsPerS` as on `throwTo`.
 */
export function throwToSpot(state: PlayState, spot: Vec, config: ResolvedConfig, style: ThrowStyle = config.qb.defaultThrowStyle, speedYdsPerS?: number): PlayState {
  const qb = holder(state);
  if (!qb) return state;
  const to = { x: clamp(spot.x, 0, config.sport.field.widthYds), y: spot.y };
  let target: Stone | null = null;
  for (const d of state.disks) if (isReceiver(d) && (!target || distance(d.pos, to) < distance(target.pos, to))) target = d;
  if (!target) return state;
  const speed = inputBallSpeed(qb, speedYdsPerS, config);
  const totalMs = ticksTo(qb, to, config, style, state, speed) * config.sim.tickMs;
  const thrown = launch(state, target.id, to, totalMs, config, style, undefined, speed, true);
  return { ...thrown, qb: { ...thrown.qb, decision: { type: 'throw', targetId: target.id, target: to, flightMs: flownMs(thrown, state, totalMs, speed) } } };
}

/** The flight a person's throw records: with his own speed, the ball's (it may come down short); otherwise `totalMs`. */
const flownMs = (thrown: PlayState, before: PlayState, totalMs: number, speed: number | undefined): number =>
  speed !== undefined && thrown.ball.status === 'inFlight' ? thrown.ball.arriveMs - before.timeMs : totalMs;

/** A person throws it away: the play ends, nothing gained, nothing lost. */
export function throwAway(state: PlayState, config: ResolvedConfig): PlayState {
  return holder(state) ? endPlay(state, 'noContest', 'throwaway', config) : state;
}
