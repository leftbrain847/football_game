import type { ResolvedConfig } from '../config/game';
import type { PlayState } from '../sim/state';

import type { Vec } from '../math/vec';

/** What the QB does this tick. */
export type QbDecision =
  | { type: 'hold' }
  | { type: 'throwaway' }
  | { type: 'throw'; targetId: string; target: Vec; flightMs: number };

export interface QbEvaluation {
  decision: QbDecision;
  /** Score per receiver id, logged for overlays and tuning. */
  scores: Record<string, number>;
}

export interface QbContext {
  /** Ms since the snap. */
  elapsedMs: number;
  /** The pocket timer has expired: the QB must get rid of the ball. */
  forced: boolean;
  /** A free rusher is closing on him (`qb.pressure.radiusYds`): get it out now. */
  pressured: boolean;
}

/** A pure QB brain: called on decision ticks during the live phase. */
export interface QbPolicy {
  evaluate(state: PlayState, config: ResolvedConfig, ctx: QbContext): QbEvaluation;
}
