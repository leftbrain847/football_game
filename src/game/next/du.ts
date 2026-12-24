import type { NextFeature } from './types';

/** Your defender (lane DU): what turning it on hands the engine. */
export const NEXT_DU: NextFeature = {
  id: 'du',
  title: 'Your defender',
  note: 'Rush moves, hit stick, swat or pick.',
  ready: false,
  layer: { next: { du: { enabled: true } } },
};
