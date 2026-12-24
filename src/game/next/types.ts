import type { DeepPartial, LayeredConfig } from '../../../engine/src';

/** One feature of the next gameplay, switched on its own. */
export interface NextFeature {
  id: string;
  title: string;
  /** One plain line for the settings row. */
  note: string;
  /** False until the feature does something: no row in Settings and never on. */
  ready: boolean;
  /** The engine layer while it is on. */
  layer: DeepPartial<LayeredConfig>;
}
