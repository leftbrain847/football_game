import type { NextFeature } from './types';

/** Passing (lane QB): what turning it on hands the engine. */
export const NEXT_QB: NextFeature = {
  id: 'qb',
  title: 'Passing',
  note: 'Press a receiver\u2019s dot and drag a little to lead him or throw behind him. Balls go high or low to beat his man.',
  ready: true,
  layer: { next: { qb: { enabled: true } } },
};
