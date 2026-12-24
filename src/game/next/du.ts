import type { NextFeature } from './types';

/** Your defender (lane DU): what turning it on hands the engine. */
export const NEXT_DU: NextFeature = {
  id: 'du',
  title: 'Your defender',
  note: 'On defense, the d-pad: swim, rip, bull or spin off a block, timed as the ring closes on his hands.',
  ready: true,
  layer: { next: { du: { enabled: true } } },
};
