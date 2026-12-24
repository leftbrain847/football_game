import type { NextFeature } from './types';

/** Zone coverage (lane CV): what turning it on hands the engine. */
export const NEXT_CV: NextFeature = {
  id: 'cv',
  title: 'Zone coverage',
  note: 'Zones pass receivers off, read where you point your shoulders and break on the ball.',
  ready: true,
  layer: { next: { cv: { enabled: true } } },
};
