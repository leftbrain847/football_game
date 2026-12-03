import type { ResolvedConfig } from '../config/game';
import { longestReactMs } from './defenseRoles';
import type { Observation, PlayState } from './state';

export function snapshot(state: PlayState): Observation {
  // Positions are never mutated (every tick builds new ones), so the snapshot can share them.
  const offense: Observation['offense'] = [];
  for (const d of state.disks) if (d.side === 'offense') offense.push({ id: d.id, pos: d.pos, vel: d.vel });
  return { timeMs: state.timeMs, offense, ball: state.ball };
}

/** Append the current moment and drop what no defender can still be reacting to. */
export function observe(state: PlayState, config: ResolvedConfig): PlayState {
  const horizon = state.timeMs - longestReactMs(config) - config.sim.tickMs;
  // Observations are in time order (one appended per tick), so the ones still kept are the newest run of them.
  const obs = state.observed;
  let first = obs.length;
  while (first > 0 && obs[first - 1]!.timeMs >= horizon) first--;
  const observed = obs.slice(first);
  observed.push(snapshot(state));
  return { ...state, observed };
}

/**
 * What a defender with `delayMs` reaction time sees now: the latest
 * observation at least that old. Observations are one per tick in time order,
 * so it's found by stepping back from the newest (a few steps at most).
 */
export function observedAt(state: PlayState, delayMs: number): Observation {
  const obs = state.observed;
  const cutoff = state.timeMs - delayMs;
  let i = obs.length - 1;
  while (i > 0 && (obs[i]?.timeMs ?? -Infinity) > cutoff) i--;
  return obs[i] ?? snapshot(state);
}
