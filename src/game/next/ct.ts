import type { NextFeature } from './types';

/** Catching (lane CT): what turning it on hands the engine. */
export const NEXT_CT: NextFeature = {
  id: 'ct',
  title: 'Catching',
  note: 'While your pass is in the air, the d-pad says how to catch it: up goes up for it, down secures it, a side catches on the run. Say nothing and he picks.',
  ready: true,
  layer: { next: { ct: { enabled: true } } },
};
