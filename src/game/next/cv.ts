import type { NextFeature } from './types';

/** Zone coverage (lane CV): what turning it on hands the engine. */
export const NEXT_CV: NextFeature = {
  id: 'cv',
  title: 'Zone coverage',
  note: 'Zones that pass receivers off and break on the ball.',
  ready: false,
  layer: { next: { cv: { enabled: true } } },
};
