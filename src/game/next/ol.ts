import type { NextFeature } from './types';

/** Pocket and rush (lane OL): what turning it on hands the engine. */
export const NEXT_OL: NextFeature = {
  id: 'ol',
  title: 'Pocket and rush',
  note: 'A pocket with a shape, stunts and rush moves.',
  ready: false,
  layer: { next: { ol: { enabled: true } } },
};
