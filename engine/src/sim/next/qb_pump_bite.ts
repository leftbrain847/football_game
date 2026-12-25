import type { ResolvedConfig } from '../../config/game';
import type { Vec } from '../../math/vec';
import type { Assignment, PlayState, Stone } from '../state';
import type { SteerCommand } from '../steering';

/** A pump under way or done: where, when, and who bit from when until when (absolute ms). */
export interface PumpState {
  aim: Vec;
  atMs: number;
  /** Pumps this down, this one included. */
  count: number;
  bites: Record<string, { fromMs: number; untilMs: number }>;
}

/**
 * Where a zone defender who bit is going now; null: he plays his zone. He goes on for the fake's spot even once the real
 * ball is up: that step late is what the fake buys.
 */
export function pumpBite(d: Stone, a: Assignment | undefined, state: PlayState, speed: number, config: ResolvedConfig): SteerCommand | null {
  const pump = state.qb.pump;
  if (!pump || !config.next.qb.enabled || state.yac || a?.type !== 'zone') return null;
  const b = pump.bites[d.id];
  return b && state.timeMs >= b.fromMs && state.timeMs < b.untilMs ? { type: 'seek', point: pump.aim, speed, arrive: true } : null;
}
