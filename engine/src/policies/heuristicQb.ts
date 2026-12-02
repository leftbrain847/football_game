import type { ResolvedConfig } from '../config/game';
import { throwErrorRadius } from '../config/qb';
import { distance, length, type Vec } from '../math/vec';
import { contestOdds, type Contestant } from '../sim/contest';
import { diskParams } from '../sim/diskParams';
import { isActiveDefender, isReceiver, passerOf, type Stone, type PlayState } from '../sim/state';
import { aimAt, touchOf } from '../sim/throwBall';
import { defenderReach, nearestThreat } from '../sim/windows';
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

/** P(intercept): the contest model, with each defender as close as its reach allows. */
function interceptChance(r: Stone, target: Vec, flightS: number, defenders: Stone[], config: ResolvedConfig, losY: number): number {
  const rp = diskParams(config, r);
  const contestants: Contestant[] = [
    { id: r.id, side: 'offense', dist: 0, closingSpeed: 0, contestAttribute: rp.contestAttribute, catchRadiusYds: rp.catchRadiusYds },
  ];
  for (const d of defenders) {
    const p = diskParams(config, d);
    const dist = Math.max(0, distance(d.pos, target) - defenderReach(d, flightS, config, losY));
    if (dist <= p.catchRadiusYds) {
      contestants.push({ id: d.id, side: 'defense', dist, closingSpeed: 0, contestAttribute: p.contestAttribute, catchRadiusYds: p.catchRadiusYds });
    }
  }
  const { probabilities } = contestOdds(contestants, config);
  return probabilities.slice(1).reduce((a, b) => a + b, 0);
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
      const { target, ticks } = aimAt(qb, r, state, config);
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
      const epa = epaOfCatch(target, state, config);
      const pIntercept = interceptChance(r, target, flightS, defenders, config, state.losY);
      const pOnTarget = onTargetChance(distance(qb.pos, target), diskParams(config, r).catchRadiusYds, config, touchOf(qb, config));
      const value =
        Math.min(openness, config.qb.opennessCap) * Math.max(config.qb.epaFloor, epa) * pOnTarget -
        config.qb.incompletionPenalty * (1 - pOnTarget) -
        config.qb.turnoverPenalty * pIntercept;
      return { receiverId: r.id, target, flightMs: ticks * config.sim.tickMs, openness, epa, pIntercept, pOnTarget, value };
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
    const options = throwOptions(state, config);
    const scores = Object.fromEntries(options.map((o) => [o.receiverId, o.value]));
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
