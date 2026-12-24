import type { NextFeature } from './types';

/** Pocket and rush (lane OL): what turning it on hands the engine. */
export const NEXT_OL: NextFeature = {
  id: 'ol',
  title: 'Pocket and rush',
  note: 'The pocket has a shape: step up and the edge runs by, drift back and he has you. Rushers have counters, swap lanes and blitz late.',
  ready: true,
  layer: { next: { ol: { enabled: true } } },
};
