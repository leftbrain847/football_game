import type { ResolvedConfig } from '../config/game';
import { throwErrorRadius } from '../config/qb';
import { distance, length, type Vec } from '../math/vec';
import { contestOdds, type Contestant } from '../sim/contest';
import { diskParams } from '../sim/diskParams';
import { isActiveDefender, isReceiver, passerOf, type Stone, type PlayState } from '../sim/state';
import { aimAt, movingErrorFactor, touchOf } from '../sim/throwBall';
import { expectedBodyError } from '../sim/next/qb_body';
import { readJumps } from '../sim/next/du_ai_read';
import { trajectory, type Trajectory } from '../sim/advanceDisk';
import { nearestThreat, threatMargin } from '../sim/windows';
import { expectedPoints } from './epaLookup';
import type { QbDecision, QbEvaluation, QbPolicy } from './qbPolicy';
import type { Tendencies } from '../config/learning';
import { shrunkEpaEdges, softmax } from '../sim/learning';
import { nextFloat } from '../math/rng';
import * as det from '../math/det';

export interface ThrowOption {
  receiverId: string;
  target: Vec;
  flightMs: number;
  openness: number;
  epa: number;
  pIntercept: number;
  /** Chance the throw lands within the receiver's catch radius, given QB accuracy. */
  pOnTarget: number;
  /** Chance it's caught: on target, then the receiver wins the catch contest (discounted for hang time). */
  pCatch: number;
  /** The QB is reading this receiver now (his route's read window is open; see `qb.reads`). */
  inRead: boolean;
  value: number;
}

/** The room the QB wants around a catch point, on top of each defender's reach: `qb.window`, growing with the ball's time in the air. */
export const windowPad = (flightS: number, config: ResolvedConfig): number => config.qb.window.padYds + config.qb.window.padYdsPerS * flightS;

/** Error is uniform in a disc, so P(within catch radius) = (catchRadius / errorRadius)², capped at 1. */
export function onTargetChance(throwYds: number, catchRadiusYds: number, config: ResolvedConfig, touch = 1, moving = 1): number {
  const err = throwErrorRadius(throwYds, config.qb.accuracy, touch) * moving;
  return err <= catchRadiusYds ? 1 : det.pow(catchRadiusYds / err, 2);
}

/** Expected points added by a catch at `target` (a touchdown is worth the sport's touchdown points). */
function epaOfCatch(target: Vec, state: PlayState, config: ResolvedConfig): number {
  const { down, distance: dist, yardsToGoal } = state.situation;
  const before = expectedPoints(config.qb.epa, down, dist, yardsToGoal);
  const gain = target.y - state.losY;
  const ytg = yardsToGoal - gain;
  if (ytg <= 0) return (config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0) - before;
  if (config.qb.valueModel === 'fieldPosition') return expectedPoints(config.qb.epa, down, dist, ytg) - before;
  const firstDown = gain >= dist;
  const after = expectedPoints(config.qb.epa, firstDown ? 1 : down + 1, firstDown ? Math.min(dist, ytg) : dist - gain, ytg);
  return after - before;
}

/**
 * The catch contest as the QB sees it before he lets it go: the receiver
 * reaching for a ball off by the typical miss (two thirds of the error
 * radius), each defender as close as his reach in the flight time allows,
 * and the ground. Returns the chance of a catch and of an interception.
 */
function catchOdds(r: Stone, target: Vec, flightS: number, missYds: number, defenders: Stone[], config: ResolvedConfig, state: PlayState): { pCatch: number; pInt: number } {
  const rp = diskParams(config, r);
  const contestants: Contestant[] = [
    { id: r.id, side: 'offense', dist: Math.min(missYds, rp.catchRadiusYds), closingSpeed: 0, contestAttribute: rp.contestAttribute, catchRadiusYds: rp.catchRadiusYds },
  ];
  const men: { d: Stone; as: Contestant }[] = [];
  for (const d of defenders) {
    const p = diskParams(config, d);
    const dist = Math.max(0, threatMargin(d, target, flightS, config, state.losY) - windowPad(flightS, config));
    const as: Contestant = { id: d.id, side: 'defense', dist, closingSpeed: 0, contestAttribute: p.contestAttribute, catchRadiusYds: p.catchRadiusYds };
    men.push({ d, as });
    if (dist <= p.catchRadiusYds) contestants.push(as);
  }
  // Defenders who go up for the ball (`next.du.ai`): he knows what each of them will do about this throw.
  const read = readJumps(state, contestants[0]!, men, target.y, config);
  if (read) return read;
  const { probabilities, tipped } = contestOdds(contestants, config);
  if (tipped) return { pCatch: 0, pInt: 0 };
  const defense = probabilities.slice(1).reduce((a, b) => a + b, 0);
  return { pCatch: probabilities[0] ?? 0, pInt: defense * config.resolution.interceptChance };
}

/** Expected points added by an incompletion: the next down at the same spot (fourth down: the ball goes over, a turnover). */
function epaOfIncompletion(state: PlayState, config: ResolvedConfig): number {
  const { down, distance: dist, yardsToGoal } = state.situation;
  if (config.qb.valueModel === 'fieldPosition') return 0;
  if (down >= config.sport.series.downsPerSeries) return -config.qb.turnoverPenalty;
  return expectedPoints(config.qb.epa, down + 1, dist, yardsToGoal) - expectedPoints(config.qb.epa, down, dist, yardsToGoal);
}

/**
 * Is the QB reading this receiver now? A route becomes a read once the
 * receiver is within `reads.anticipationMs` of his first break (or his only
 * waypoint), and a route that keeps going stops being one once he's
 * `reads.windowYds` past that break (the QB has moved on in his progression). Players with no route (blocking, settled) are never reads.
 */
export function inReadWindow(r: Stone, future: Trajectory, config: ResolvedConfig, losY = Number.NEGATIVE_INFINITY): boolean {
  const q = config.qb.reads;
  if (!q.enabled) return true;
  const path = r.path;
  if (!path || path.kind !== 'route') return false;
  const n = path.waypoints.length;
  if (n === 0) return true;
  // A straight vertical has no break to time: it's a read once he's deep enough.
  if (n === 1 && path.end === 'continue') return r.pos.y - losY >= q.verticalOpenYds && r.pos.y - losY <= q.verticalOpenYds + q.windowYds;
  if (path.index === 0) return (future.at(Math.ceil(q.anticipationMs / config.sim.tickMs)).path?.index ?? 0) > 0;
  const first = path.waypoints[0];
  if (path.end === 'continue' && first) return distance(r.pos, first) <= q.windowYds;
  return true;
}

/**
 * Score every receiver as a throw option. Separation is measured where it
 * matters: at the target point when the ball arrives, net of each defender's reach.
 */
export function throwOptions(state: PlayState, config: ResolvedConfig): ThrowOption[] {
  const qb = passerOf(state);
  if (!qb) return [];
  const defenders = state.disks.filter(isActiveDefender);
  const w = config.qb.weights;
  return state.disks
    .filter(isReceiver)
    .map((r) => {
      const future = trajectory(r, config, state.losY, state.timeMs);
      const { target, ticks } = aimAt(qb, r, state, config, config.qb.defaultThrowStyle, future);
      const flightS = (ticks * config.sim.tickMs) / 1000;
      // Separation is capped at the field's width; a defender further off than that doesn't count as nearest.
      const threat = nearestThreat(target, flightS, defenders, config, state.losY);
      const separation = Math.min(threat.marginYds - windowPad(flightS, config), config.sport.field.widthYds);
      const nearest = threat.marginYds < config.sport.field.widthYds ? threat.defender : null;
      let closing = 0;
      let leverage = 0;
      if (nearest) {
        const gap = distance(nearest.pos, r.pos) || 1;
        const ux = (r.pos.x - nearest.pos.x) / gap;
        const uy = (r.pos.y - nearest.pos.y) / gap;
        closing = (nearest.vel.x - r.vel.x) * ux + (nearest.vel.y - r.vel.y) * uy;
        const speed = length(r.vel);
        leverage = speed > config.sim.restSpeedEpsilon ? (r.vel.x * ux + r.vel.y * uy) / speed : 0;
      }
      const openness = w.separation * separation - w.closingSpeed * closing + w.leverage * leverage - w.flightTime * flightS;
      // A man running open catches it in stride and keeps going.
      const yac = config.qb.yacPerOpenYd * Math.max(0, Math.min(openness, config.qb.opennessCap));
      const epa = epaOfCatch({ x: target.x, y: target.y + yac }, state, config);
      const throwYds = distance(qb.pos, target);
      // He knows he's less accurate on the move (and throwing back across his body).
      const moving = config.next.qb.enabled ? expectedBodyError(state, target, config) : movingErrorFactor(qb, target, config);
      const pOnTarget = onTargetChance(throwYds, diskParams(config, r).catchRadiusYds, config, touchOf(qb, config), moving);
      const miss = (2 / 3) * throwErrorRadius(throwYds, config.qb.accuracy, touchOf(qb, config)) * moving;
      const odds = catchOdds(r, target, flightS, miss, defenders, config, state);
      // The longer it hangs, the more can go wrong that he can't see yet.
      const pCatch = odds.pCatch * pOnTarget * Math.max(0, 1 - config.qb.doubtPerFlightS * flightS);
      const pIntercept = odds.pInt;
      const pIncomplete = Math.max(0, 1 - pCatch - pIntercept);
      const inc = epaOfIncompletion(state, config);
      const mean = pCatch * epa + pIncomplete * inc - config.qb.turnoverPenalty * pIntercept;
      // Risk: the spread of the outcomes (a deep shot is boom or bust).
      const spread = Math.sqrt(Math.max(0, pCatch * epa * epa + pIncomplete * inc * inc + pIntercept * config.qb.turnoverPenalty * config.qb.turnoverPenalty - mean * mean));
      const value =
        mean -
        config.qb.riskAversion * spread +
        config.qb.opennessValue * Math.max(-config.qb.opennessCap, Math.min(openness, config.qb.opennessCap));
      return { receiverId: r.id, target, flightMs: ticks * config.sim.tickMs, openness, epa, pIntercept, pOnTarget, pCatch, inRead: inReadWindow(r, future, config, state.losY), value };
    });
}

/** Threshold + margin, plus patience that runs out with the pocket timer. */
export function requiredValue(elapsedMs: number, config: ResolvedConfig): number {
  const left = Math.max(0, 1 - elapsedMs / config.sim.pocketTimerMs);
  return config.qb.throwThreshold + config.qb.throwMargin + config.qb.patience * left;
}

/** Where the QB is in his progression after this look: the read he's on and since when (see `qb.reads.progression`). */
export interface ReadPosition {
  read: number;
  readSinceMs: number | null;
}

/**
 * Walk the progression: the receiver he's on, and whether to move on. His
 * clock on a read starts once its window opens (or when he gets to it, if it
 * never does); after `dwellMs` open (or `maxWaitMs` waiting) he moves to the
 * next. Returns the option he may throw now (`null` = none yet) and his new position.
 */
export function progressionLook(state: PlayState, options: ThrowOption[], elapsedMs: number, config: ResolvedConfig): { option: ThrowOption | null; all: boolean; pos: ReadPosition } {
  const prog = state.qb.progression;
  const P = config.qb.reads.progression;
  let read = state.qb.read;
  let since = state.qb.readSinceMs;
  // Each look moves on at most as far as time allows: several reads can go by in one look only if their time is up.
  for (let guard = 0; guard <= prog.length; guard++) {
    if (read >= prog.length) return { option: null, all: true, pos: { read, readSinceMs: since } };
    const o = options.find((x) => x.receiverId === prog[read]) ?? null;
    const open = !!o && o.inRead;
    if (since === null) since = elapsedMs;
    const waited = elapsedMs - since;
    if (open && waited < P.dwellMs) return { option: o, all: false, pos: { read, readSinceMs: since } };
    if (!open && waited < P.maxWaitMs) {
      // Not open yet: wait for it (his clock restarts when it opens).
      return { option: null, all: false, pos: { read, readSinceMs: since } };
    }
    read++;
    since = elapsedMs;
  }
  return { option: null, all: true, pos: { read, readSinceMs: since } };
}

/** The passer is in the tackle box (`qb.pressure.tackleBoxYds`), where he tries to buy time before throwing it away. */
export function inPocket(state: PlayState, config: ResolvedConfig): boolean {
  const box = config.qb.pressure.tackleBoxYds;
  const qb = passerOf(state);
  return box !== null && !!qb && Math.abs(qb.pos.x - state.spotX) <= box;
}

/** A read he'll throw on rhythm: unlikely picked, and either likely caught and worth it or a shot worth taking (`qb.reads.progression`). */
export function isOpenRead(o: ThrowOption, config: ResolvedConfig): boolean {
  const p = config.qb.reads.progression;
  if (o.pIntercept > p.maxIntercept) return false;
  return (o.pCatch >= p.minCatch && o.value >= p.minValue) || (o.pCatch >= p.shotMinCatch && o.value >= p.shotValue);
}

/**
 * Throws to the best option once it clears the threshold, or to the best
 * available when forced or under pressure. With a progression he only throws
 * to the read he's on (past the last read, to anyone).
 */
export const heuristicQb: QbPolicy = {
  evaluate(state, config, ctx) {
    const all = throwOptions(state, config);
    const scores = Object.fromEntries(all.map((o) => [o.receiverId, o.value]));
    const urgent = ctx.forced || ctx.pressured;
    const progressing = state.qb.progression.length > 0 && config.qb.reads.enabled && config.qb.reads.progression.enabled;
    let options: ThrowOption[];
    let position: ReadPosition | undefined;
    if (urgent) options = all;
    else if (progressing) {
      const look = progressionLook(state, all, ctx.elapsedMs, config);
      position = look.pos;
      // Past his last read: a route still in its window, or anyone underneath (he won't heave it to a man he's stopped reading).
      options = look.all ? all.filter((o) => o.inRead || o.target.y - state.losY <= config.qb.reads.progression.lateMaxAirYds) : look.option ? [look.option] : [];
    } else options = all.filter((o) => o.inRead);
    const best = options.reduce<ThrowOption | null>((b, o) => (!b || o.value > b.value ? o : b), null);
    let decision: QbDecision = { type: 'hold' };
    let chose: Pick<QbEvaluation, 'rng' | 'decided'> = {};
    if (!best) decision = ctx.forced ? { type: 'throwaway' } : { type: 'hold' };
    else if (ctx.pressured && !ctx.forced && (best.value < config.qb.pressure.throwAwayBelow || best.pCatch < config.qb.pressure.minCatch)) {
      // Nobody worth it: out of the pocket he throws it away; in it he first tries to buy time (`pressure.holdMs`), and may
      // take the sack. That's the model's call; he may hold on or force it instead (`pressure.choice`, his own record).
      const model = inPocket(state, config) && (ctx.pressuredMs ?? 0) < config.qb.pressure.holdMs ? 1 : 0;
      const qb = passerOf(state)!;
      const odds = pressureOdds(model, config, state.tendencies?.[qb.id]);
      const roll = nextFloat(state.rng);
      const option = roll.value < odds[0]! ? 0 : roll.value < odds[0]! + odds[1]! ? 1 : 2;
      chose = { rng: roll.state, decided: [qb.id, 'throwaway', option] };
      decision = option === 0 ? { type: 'throwaway' } : option === 1 ? { type: 'hold' } : { type: 'throw', targetId: best.receiverId, target: best.target, flightMs: best.flightMs };
    }
    else if (urgent || (position ? isOpenRead(best, config) : best.value > requiredValue(ctx.elapsedMs, config))) {
      decision = { type: 'throw', targetId: best.receiverId, target: best.target, flightMs: best.flightMs };
    }
    return { decision, scores, ...(position ? { read: position } : {}), ...chose };
  },
};

/**
 * Under pressure with nobody worth a throw: the odds he throws it away, holds on or forces it (`DECISIONS.throwaway`
 * order). `model` is the option the pocket rule calls (0 throw it away, 1 hold); his record leans it (`pressure.choice`).
 */
export function pressureOdds(model: number, config: ResolvedConfig, record?: Tendencies): number[] {
  const C = config.qb.pressure.choice;
  const e = shrunkEpaEdges(record, 'throwaway', C);
  const w = [0, 0, C.forcePrior];
  w[model] = C.modelWeight;
  return softmax(w.map((x, i) => x + Math.max(-C.maxShift, Math.min(C.maxShift, C.leanPerEpa * (e[i] ?? 0)))));
}
