import { DEFAULT_NEXT_CT } from '../../../engine/src';
import type { NextFeature } from './types';

/** Catching (lane CT): what turning it on hands the engine. */
export const NEXT_CT: NextFeature = {
  id: 'ct',
  title: 'Catching',
  note: 'While your pass is in the air, the d-pad says how to catch it: up goes up for it, down secures it, a side catches on the run. Say nothing and he picks.',
  ready: true,
  // Every number, not just the switch: a logged snap keeps the ones it was played with when they are tuned later.
  layer: { next: { ct: { ...DEFAULT_NEXT_CT, enabled: true } } },
};
