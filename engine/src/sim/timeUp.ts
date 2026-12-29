import type { ResolvedConfig } from '../config/game';
import type { PlayState } from './state';

/**
 * The longest any play runs, ms from the snap: `sim.maxPlayDurationMs`, then as long as a carry may last after it, or
 * as long again when that is longer (a ball thrown at the last moment has time to come down). At it the play ends
 * whatever is going on (`timeUp`): with a very slow throw, or almost no gravity, a pass can hang for minutes.
 */
export const playCapMs = (config: ResolvedConfig): number =>
  config.sim.maxPlayDurationMs + Math.max(config.sim.maxPlayDurationMs, config.yac.enabled ? config.yac.maxMs : 0);

/** The play has run as long as a play may. A ball in the air is dead where it is, a carrier is down, a loose ball is fallen on. */
export const timeUp = (state: PlayState, config: ResolvedConfig): boolean =>
  state.timeMs - (state.snapTimeMs ?? state.timeMs) >= playCapMs(config);
