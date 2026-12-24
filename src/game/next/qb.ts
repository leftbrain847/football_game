import type { NextFeature } from './types';

/** Passing (lane QB): what turning it on hands the engine. */
export const NEXT_QB: NextFeature = {
  id: 'qb',
  title: 'Passing',
  note: 'Set your feet to throw true. On the run, across the body, off the back foot or hit, the ball misses its own way.',
  ready: true,
  layer: { next: { qb: { enabled: true } } },
};
