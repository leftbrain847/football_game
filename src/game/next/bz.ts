import type { NextFeature } from './types';

/** Every body size (lane BZ): what turning it on hands the engine. */
export const NEXT_BZ: NextFeature = {
  id: 'bz',
  title: 'Every body size',
  note: 'Very small and very big players that move and hit like it.',
  ready: false,
  layer: { next: { bz: { enabled: true } } },
};
