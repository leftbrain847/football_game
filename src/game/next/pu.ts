import type { NextFeature } from './types';

/** Pursuit (lane PU): what turning it on hands the engine. */
export const NEXT_PU: NextFeature = {
  id: 'pu',
  title: 'Pursuit',
  note: 'Better angles and team tackling in the open field.',
  ready: false,
  layer: { next: { pu: { enabled: true } } },
};
