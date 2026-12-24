import type { NextFeature } from './types';

/** Pursuit (lane PU): what turning it on hands the engine. */
export const NEXT_PU: NextFeature = {
  id: 'pu',
  title: 'Pursuit',
  note: 'Defenders share out the carrier: one forces, one squeezes, one stays home for the cutback, and the last man buys time.',
  ready: true,
  layer: { next: { pu: { enabled: true } } },
};
