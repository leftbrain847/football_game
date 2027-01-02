/** The learned drill's fixed settings: one config for training, practice on your phone and the rep you play. */
import { resolveConfig, type DeepPartial, type LayeredConfig, type ResolvedConfig } from '../../../engine/src';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../next';
import { laneBase, matchupLayer } from './matchup';

let made: ResolvedConfig | null = null;
/** The engine as games play it (every feature on, whatever your switches say), in the lane. */
export const learnedConfig = Object.assign((): ResolvedConfig => (made ??= resolveConfig(laneBase(), ...learnedConfig.layers(), matchupLayer())), {
  layers: (): DeepPartial<LayeredConfig>[] => nextLayers(DEFAULT_NEXT_SETTINGS),
});
