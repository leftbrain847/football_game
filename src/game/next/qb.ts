import type { NextFeature } from './types';

/** Passing (lane QB): what turning it on hands the engine. */
export const NEXT_QB: NextFeature = {
  id: 'qb',
  title: 'Passing',
  note: 'Throw with your feet set: on the run, across the body, off the back foot or hit, the ball misses its own way. Press a receiver\u2019s dot and drag a little to lead him or throw behind him; balls go high or low to beat his man.',
  ready: true,
  layer: { next: { qb: { enabled: true } } },
};
