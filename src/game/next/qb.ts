import type { NextFeature } from './types';

/** Passing (lane QB): what turning it on hands the engine. */
export const NEXT_QB: NextFeature = {
  id: 'qb',
  title: 'Passing',
  note: 'Touch, lob and bullet balls, body position and pressure.',
  ready: false,
  layer: { next: { qb: { enabled: true } } },
};
