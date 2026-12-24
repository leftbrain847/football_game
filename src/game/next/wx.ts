import type { NextFeature } from './types';

/** Conditions (lane WX): what turning it on hands the engine. */
export const NEXT_WX: NextFeature = {
  id: 'wx',
  title: 'Conditions',
  note: 'Weather, stamina and penalties.',
  ready: false,
  layer: { next: { wx: { enabled: true } } },
};
