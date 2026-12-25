import type { NextFeature } from './types';

/** Conditions (lane WX): what turning it on hands the engine. */
export const NEXT_WX: NextFeature = {
  id: 'wx',
  title: 'Conditions',
  note: 'Some games are played in rain, snow, wind or heat, for both teams. Long drives tire the men who run the most.',
  ready: true,
  layer: { next: { wx: { enabled: true } } },
};
