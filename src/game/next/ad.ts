import type { NextFeature } from './types';

/** Smarter defense (lane AD): what turning it on hands the engine. */
export const NEXT_AD: NextFeature = {
  id: 'ad',
  title: 'Smarter defense',
  note: 'The defense learns what you call this game and leans on it, and hides what it plays. Sit it on the run, then go deep. (In a league whose defenses don’t adapt, it only does what everybody does at the goal line or late.)',
  ready: true,
  layer: { next: { ad: { enabled: true } } },
};
