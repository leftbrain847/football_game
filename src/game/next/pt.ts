import type { NextSettings } from './index';
import type { NextFeature } from './types';

/**
 * Game-day presentation (lane PT): the replay and the cards between plays. Drawing only: no engine layer, so it is not
 * in `NEXT_FEATURES` (whose ids are the engine's slots); the screen reads it with `ptIn` and its own settings row.
 */
export const NEXT_PT: NextFeature = {
  id: 'pt',
  title: 'Game-day presentation',
  note: 'A quick replay after a big play. Tap to skip it; the hurry-up never waits for it.',
  ready: true,
  layer: {},
};

/** Is it on? */
export const ptIn = (s: NextSettings): boolean => s.on && !s.off.includes(NEXT_PT.id);
