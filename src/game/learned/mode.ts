/** A learned rep's fixed settings: one config a line-up depth, the same for training, practice on your phone and the rep you play. */
import { resolveConfig, type DeepPartial, type LayeredConfig, type ResolvedConfig } from '../../../engine/src';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../next';
import { depthFor, drawPair, laneBase, matchupLayer, type Pair } from './matchup';
import { drawSituation, type Situation } from './situation';

/** What a rep is played under: the engine's config and the situation both men know. */
export interface Scene { config: ResolvedConfig; sit: Situation }
export interface RepSpec { pair: Pair; sit: Situation }

export const engineLayers = (): DeepPartial<LayeredConfig>[] => nextLayers(DEFAULT_NEXT_SETTINGS);
const made = new Map<number, ResolvedConfig>();
/** The engine as games play it (every feature on, whatever your switches say), in the lane, the tackler lined up for the distance. */
export function sceneOf(sit: Situation): Scene {
  const depth = depthFor(sit);
  let config = made.get(depth);
  if (!config) made.set(depth, (config = resolveConfig(laneBase(), ...engineLayers(), matchupLayer(depth))));
  return { config, sit };
}
/** A rep for a seed: two men and a situation, all drawn (or the situation given). */
export const drawRep = (seed: number, sit: Situation | null = null): RepSpec => ({ pair: drawPair(seed), sit: sit ?? drawSituation(seed) });
