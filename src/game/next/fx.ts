import type { NextFeature } from './types';

/** Field effects (lane FX): what turning it on hands the engine. */
export const NEXT_FX: NextFeature = {
  id: 'fx',
  title: 'Field effects',
  note: 'Hard cuts and tackles throw turf and leave marks on the field.',
  ready: true,
  layer: { next: { fx: { enabled: true } } },
};
