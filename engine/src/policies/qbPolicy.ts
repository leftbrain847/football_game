import type { ResolvedConfig } from '../config/game';
import type { PlayState } from '../sim/state';
import type { DecisionRecord } from '../config/learning';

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
  /** Where he is in his progression after this look (absent = unchanged). */
  read?: { read: number; readSinceMs: number | null };
  /** The play's rng after any roll the look made (absent = none). */
  rng?: number;
  /** A decision for his record this look made (config/learning.ts; the last one a play stands). */
  decided?: DecisionRecord;
}

export interface QbContext {
  /** Ms since the snap. */
  elapsedMs: number;
  /** The pocket timer has expired: the QB must get rid of the ball. */
  forced: boolean;
  /** A free rusher is closing on him (`qb.pressure.radiusYds`): get it out now. */
  pressured: boolean;
  /** How long since he first felt pressure this play, in ms (0 if he hasn't). */
  pressuredMs?: number;
}

/** A pure QB brain: called on decision ticks during the live phase. */
export interface QbPolicy {
  evaluate(state: PlayState, config: ResolvedConfig, ctx: QbContext): QbEvaluation;
}
