import type { ResolvedConfig } from '../config/game';
import { qbPolicy } from '../policies/registry';
import { endPlay } from './endPlay';
import { holder, type PlayState } from './state';
import { launch } from './throwBall';
import { pressureOn } from './trenches';

/**
 * Live phase, while the QB holds the ball: on each decision tick (every
 * `decisionCadenceMs`, and always once the pocket timer has expired) ask
 * the QB policy what to do. A throw launches the ball toward its target point.
 */
export function qbTick(state: PlayState, config: ResolvedConfig): PlayState {
  const qb = holder(state);
  if (!qb) return state;

  const elapsedMs = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  const forced = elapsedMs >= config.sim.pocketTimerMs;
  const last = state.qb.lastDecisionMs;
  const pressured = pressureOn(state, config);
  const due = forced || pressured || last === null || elapsedMs - last >= config.qb.decisionCadenceMs;
  if (!due) return state;

  const { decision, scores } = qbPolicy(config.qb.policy).evaluate(state, config, { elapsedMs, forced, pressured });
  const next: PlayState = { ...state, qb: { ...state.qb, lastDecisionMs: elapsedMs, scores, decision } };
  if (decision.type === 'throw') return launch(next, decision.targetId, decision.target, decision.flightMs, config);
  // The pocket timer is a rule, not a suggestion: a forced QB that holds throws it away.
  if (decision.type === 'throwaway') return endPlay(next, 'noContest', 'throwaway', config);
  if (forced) return endPlay(next, 'noContest', 'pocketExpired', config);
  return next;
}
