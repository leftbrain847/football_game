import type { ResolvedConfig } from '../config/game';
import { qbPolicy } from '../policies/registry';
import { endPlay } from './endPlay';
import { holder, type PlayState } from './state';
import { launch } from './throwBall';
import { pressureOn } from './trenches';
import { nextFloat } from '../math/rng';
import { ratingFactor } from './ratings';

/**
 * Live phase, while the QB holds the ball: on each decision tick (every
 * `decisionCadenceMs`, and always once the pocket timer has expired) ask
 * the QB policy what to do. A throw launches the ball toward its target point.
 */
export function qbTick(state: PlayState, config: ResolvedConfig): PlayState {
  const qb = holder(state);
  if (!qb) return state;
  // Mid-throw: the ball leaves his hand once the motion is done.
  const w = state.qb.windup;
  if (w) {
    if (state.timeMs < w.releaseAtMs) return state;
    const released = { ...state, qb: { ...state.qb, windup: null } };
    if (w.away) return endPlay(released, 'noContest', 'throwaway', config);
    return launch(released, w.targetId, w.aim, Math.max(config.sim.tickMs, w.arriveMs - state.timeMs), config, config.qb.defaultThrowStyle, 0);
  }

  const elapsedMs = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  const forced = elapsedMs >= config.sim.pocketTimerMs;
  const last = state.qb.lastDecisionMs;
  // A rusher in his face: he feels it only some of the time (`qb.pressure.feelPerTick`, his awareness helps).
  let rng = state.rng;
  let pressured = false;
  if (pressureOn(state, config)) {
    const roll = nextFloat(rng);
    rng = roll.state;
    const feel = config.qb.pressure.feelPerTick * ratingFactor(qb, 'awareness', config.ratings.effects.awareness, config.ratings);
    pressured = roll.value < feel;
  }
  const since = state.qb.pressuredSinceMs ?? (pressured ? elapsedMs : null);
  const due = forced || pressured || last === null || elapsedMs - last >= config.qb.decisionCadenceMs;
  if (!due) return rng === state.rng && since === state.qb.pressuredSinceMs ? state : { ...state, rng, qb: { ...state.qb, pressuredSinceMs: since } };

  const pressuredMs = since === null ? 0 : elapsedMs - since;
  const { decision, scores, read } = qbPolicy(config.qb.policy).evaluate({ ...state, rng }, config, { elapsedMs, forced, pressured, pressuredMs });
  const next: PlayState = { ...state, rng, qb: { ...state.qb, lastDecisionMs: elapsedMs, scores, decision, pressuredSinceMs: since, ...(read ?? {}) } };
  if (decision.type === 'throw') {
    const releaseMs = Math.ceil(config.qb.releaseMs / config.sim.tickMs) * config.sim.tickMs;
    if (releaseMs === 0) return launch(next, decision.targetId, decision.target, decision.flightMs, config);
    // The throwing motion: the aim already allows for it (`flightMs` counts the release).
    const windup = { targetId: decision.targetId, aim: decision.target, arriveMs: state.timeMs + decision.flightMs, releaseAtMs: state.timeMs + releaseMs };
    return { ...next, qb: { ...next.qb, windup } };
  }
  // The pocket timer is a rule, not a suggestion: a forced QB that holds throws it away.
  if (decision.type === 'throwaway') {
    // Throwing it away takes the same motion (with `qb.throwAwayWindup`): he can be sacked before it's gone.
    const releaseMs = config.qb.throwAwayWindup ? Math.ceil(config.qb.releaseMs / config.sim.tickMs) * config.sim.tickMs : 0;
    if (releaseMs === 0 || forced) return endPlay(next, 'noContest', 'throwaway', config);
    const windup = { targetId: '', aim: qb.pos, arriveMs: state.timeMs + releaseMs, releaseAtMs: state.timeMs + releaseMs, away: true };
    return { ...next, qb: { ...next.qb, windup } };
  }
  if (forced) return endPlay(next, 'noContest', 'pocketExpired', config);
  return next;
}
