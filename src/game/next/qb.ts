import type { NextFeature } from './types';

/** Passing (lane QB): what turning it on hands the engine. */
export const NEXT_QB: NextFeature = {
  id: 'qb',
  title: 'Passing',
  note: 'Throw with your feet set, or it misses its own way. Drag off a dot to lead him or throw behind him. The d-pad fakes a throw.',
  ready: true,
  layer: { next: { qb: { enabled: true } } },
};
