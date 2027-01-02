/** The engine as games play it, every feature on whatever your switches say: what every learned drill lays its own layer over. */
import type { DeepPartial, LayeredConfig } from '../../../engine/src';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../next';

export const engineLayers = (): DeepPartial<LayeredConfig>[] => nextLayers(DEFAULT_NEXT_SETTINGS);
