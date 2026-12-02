import type { ResolvedConfig } from '../config/game';
import type { DefenseMemory, PlayState } from '../sim/state';
import type { SteerCommand } from '../sim/steering';

/**
 * A pure defense brain: one steering command per defender id, every tick
 * in both pre-snap and live phases. Defenders it omits brake to a stop.
 * A learned policy implements this same interface.
 */
export interface DefenseOutput {
  commands: Record<string, SteerCommand>;
  memory: DefenseMemory;
}

export interface DefensePolicy {
  commands(state: PlayState, config: ResolvedConfig): DefenseOutput;
}
