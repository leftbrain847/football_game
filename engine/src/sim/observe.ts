import type { ResolvedConfig } from '../config/game';
import { longestReactMs } from './defenseRoles';
import type { Observation, PlayState } from './state';

export function snapshot(state: PlayState): Observation {
  return {
    timeMs: state.timeMs,
    offense: state.disks
      .filter((d) => d.side === 'offense')
      // Positions are never mutated (every tick builds new ones), so the snapshot can share them.
      .map((d) => ({ id: d.id, pos: d.pos, vel: d.vel })),
    ball: state.ball,
  };
}

/** Append the current moment and drop what no defender can still be reacting to. */
export function observe(state: PlayState, config: ResolvedConfig): PlayState {
  const horizon = state.timeMs - longestReactMs(config) - config.sim.tickMs;
  const observed = [...state.observed.filter((o) => o.timeMs >= horizon), snapshot(state)];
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
