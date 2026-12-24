import type { NextFeature } from './types';

/** Every body size (lane BZ): what turning it on hands the engine. */
export const NEXT_BZ: NextFeature = {
  id: 'bz',
  title: 'Every body size',
  note: 'From 1 to 13 feet and 100 to 1,500 pounds: they move, hit, catch and take up room like it.',
  ready: true,
  layer: { next: { bz: { enabled: true } } },
};
