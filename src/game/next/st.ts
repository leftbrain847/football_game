import type { NextFeature } from './types';

/** Star players (lane ST): what turning it on hands the engine. */
export const NEXT_ST: NextFeature = {
  id: 'st',
  title: 'Star players',
  note: 'Great players play differently, not only better.',
  ready: false,
  layer: { next: { st: { enabled: true } } },
};
