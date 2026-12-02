import type { ResolvedConfig } from '../config/game';
import { throwErrorRadius } from '../config/qb';
import { distance, length, type Vec } from '../math/vec';
import { contestOdds, type Contestant } from '../sim/contest';
import { diskParams } from '../sim/diskParams';
import { isActiveDefender, isReceiver, passerOf, type Stone, type PlayState } from '../sim/state';
import { aimAt, touchOf } from '../sim/throwBall';
import { trajectory, type Trajectory } from '../sim/advanceDisk';
import { nearestThreat, threatMargin } from '../sim/windows';
import { expectedPoints } from './epaLookup';
import type { QbDecision, QbPolicy } from './qbPolicy';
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

/** Error is uniform in a disc, so P(within catch radius) = (catchRadius / errorRadius)², capped at 1. */
export function onTargetChance(throwYds: number, catchRadiusYds: number, config: ResolvedConfig, touch = 1): number {
  const err = throwErrorRadius(throwYds, config.qb.accuracy, touch);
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
function catchOdds(r: Stone, target: Vec, flightS: number, missYds: number, defenders: Stone[], config: ResolvedConfig, losY: number): { pCatch: number; pInt: number } {
  const rp = diskParams(config, r);
  const contestants: Contestant[] = [
    { id: r.id, side: 'offense', dist: Math.min(missYds, rp.catchRadiusYds), closingSpeed: 0, contestAttribute: rp.contestAttribute, catchRadiusYds: rp.catchRadiusYds },
  ];
  for (const d of defenders) {
    const p = diskParams(config, d);
    const dist = Math.max(0, threatMargin(d, target, flightS, config, losY));
    if (dist <= p.catchRadiusYds) {
      contestants.push({ id: d.id, side: 'defense', dist, closingSpeed: 0, contestAttribute: p.contestAttribute, catchRadiusYds: p.catchRadiusYds });
    }
  }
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
export function inReadWindow(r: Stone, future: Trajectory, config: ResolvedConfig): boolean {
  const q = config.qb.reads;
  if (!q.enabled) return true;
  const path = r.path;
  if (!path || path.kind !== 'route') return false;
  const n = path.waypoints.length;
  if (n === 0) return true;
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
      const separation = Math.min(threat.marginYds, config.sport.field.widthYds);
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
      const pOnTarget = onTargetChance(throwYds, diskParams(config, r).catchRadiusYds, config, touchOf(qb, config));
      const miss = (2 / 3) * throwErrorRadius(throwYds, config.qb.accuracy, touchOf(qb, config));
      const odds = catchOdds(r, target, flightS, miss, defenders, config, state.losY);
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
      return { receiverId: r.id, target, flightMs: ticks * config.sim.tickMs, openness, epa, pIntercept, pOnTarget, pCatch, inRead: inReadWindow(r, future, config), value };
    });
}

/** Threshold + margin, plus patience that runs out with the pocket timer. */
export function requiredValue(elapsedMs: number, config: ResolvedConfig): number {
  const left = Math.max(0, 1 - elapsedMs / config.sim.pocketTimerMs);
  return config.qb.throwThreshold + config.qb.throwMargin + config.qb.patience * left;
}

/** Throws to the best option once it clears the threshold, or to the best available when forced or under pressure. */
export const heuristicQb: QbPolicy = {
  evaluate(state, config, ctx) {
    const all = throwOptions(state, config);
    const scores = Object.fromEntries(all.map((o) => [o.receiverId, o.value]));
    // He throws to his reads; forced or under pressure, to anyone.
    const options = ctx.forced || ctx.pressured ? all : all.filter((o) => o.inRead);
    const best = options.reduce<ThrowOption | null>((b, o) => (!b || o.value > b.value ? o : b), null);
    let decision: QbDecision = { type: 'hold' };
    if (!best) decision = ctx.forced ? { type: 'throwaway' } : { type: 'hold' };
    else if (ctx.pressured && !ctx.forced && best.value < config.qb.pressure.throwAwayBelow) decision = { type: 'throwaway' };
    else if (ctx.forced || ctx.pressured || best.value > requiredValue(ctx.elapsedMs, config)) {
      decision = { type: 'throw', targetId: best.receiverId, target: best.target, flightMs: best.flightMs };
    }
    return { decision, scores };
  },
};
