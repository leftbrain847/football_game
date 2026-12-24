import type { NextFeature } from './types';

/** Pursuit (lane PU): what turning it on hands the engine. */
export const NEXT_PU: NextFeature = {
  id: 'pu',
  title: 'Pursuit',
  note: 'Defenders share out the carrier: one forces, one squeezes, one trails for the cutback, and the last man waits for help. Their runners look for the cutback.',
  ready: true,
  layer: { next: { pu: { enabled: true } } },
};
