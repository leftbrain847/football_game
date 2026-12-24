import type { NextFeature } from './types';

/** Smarter defense (lane AD): what turning it on hands the engine. */
export const NEXT_AD: NextFeature = {
  id: 'ad',
  title: 'Smarter defense',
  note: 'The defense learns what you call this game and leans on it. Every lean leaves something open.',
  ready: true,
  layer: { next: { ad: { enabled: true } } },
};
