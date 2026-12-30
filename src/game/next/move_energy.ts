/**
 * The runner's energy for moves, as a thin ring at his feet (docs/hidden_parts.json `move-energy`, 2026-12-30: "A thin
 * ring at his feet that drains"). A move uses some and it comes back as he runs (`config.moves`); with less than a move
 * costs, that move works less often, and until now nothing said so. Drawn for your own runner only, and only once he has
 * used some. It reads the play and changes nothing. Pure: no DOM.
 */
import type { PlayState, ResolvedConfig } from '../../../engine/src';
import { staminaAt } from '../../../engine/src/sim/moves';

/** What is left can do any move at full strength on its own, only the cheaper ones, or none. (A chained move costs more: `next.bc.chain.costFactor`.) */
export type EnergyTone = 'all' | 'some' | 'none';
export interface MoveEnergyShown { carrierId: string; share: number; tone: EnergyTone }

export interface MoveEnergyLook {
  /** At or over this share the ring is not drawn: he is fresh. */
  hideFrom: number;
  /** The ring's inner and outer radius, metres on a man of ordinary size: just outside the white ring at his feet. */
  ringM: [number, number];
  opacity: number;
  trackOpacity: number;
  colors: Record<EnergyTone, string> & { track: string };
}

export const MOVE_ENERGY: MoveEnergyLook = {
  hideFrom: 0.99,
  ringM: [1.1, 1.24],
  opacity: 0.95,
  trackOpacity: 0.5,
  colors: { all: '#7fd6ff', some: '#ffc93c', none: '#ff5a3c', track: '#0b0f16' },
};

/** The energy of the man with the ball now (`null`: nobody to show, or he is fresh). */
export function moveEnergy(state: Pick<PlayState, 'phase' | 'yac' | 'moves' | 'timeMs'>, config: ResolvedConfig, look: MoveEnergyLook = MOVE_ENERGY): MoveEnergyShown | null {
  const id = state.yac?.carrierId;
  if (!id || state.phase !== 'live' || !config.moves.enabled) return null;
  const share = staminaAt(state.moves, id, state.timeMs, config) / config.moves.stamina.max;
  if (share >= look.hideFrom) return null;
  // The moves that have to beat a man: the ones that weaken.
  const costs = Object.values(config.moves.moves).filter((m) => m.window).map((m) => m.cost / config.moves.stamina.max);
  return { carrierId: id, share, tone: share >= Math.max(...costs) ? 'all' : share >= Math.min(...costs) ? 'some' : 'none' };
}
