import type { NextFeature } from './types';

/** Catching (lane CT): what turning it on hands the engine. */
export const NEXT_CT: NextFeature = {
  id: 'ct',
  title: 'Catching',
  note: 'Aggressive, safe and run-after catches, toe taps.',
  ready: false,
  layer: { next: { ct: { enabled: true } } },
};
