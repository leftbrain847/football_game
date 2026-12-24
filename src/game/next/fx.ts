import type { NextFeature } from './types';

/** Field effects (lane FX): what turning it on hands the engine. */
export const NEXT_FX: NextFeature = {
  id: 'fx',
  title: 'Field effects',
  note: 'Turf, dirt, spray and marks from real contact.',
  ready: false,
  layer: { next: { fx: { enabled: true } } },
};
