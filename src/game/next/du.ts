import type { NextFeature } from './types';

/** Your defender (lane DU): what turning it on hands the engine. */
export const NEXT_DU: NextFeature = {
  id: 'du',
  title: 'Your defender',
  note: 'On defense, the d-pad: beat a block, go for the pick or knock it down, lay a hit, get your hands up. Press as the ring closes.',
  ready: true,
  layer: { next: { du: { enabled: true } } },
};
