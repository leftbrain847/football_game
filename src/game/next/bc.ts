import type { NextFeature } from './types';

/** Ball carrier (lane BC): what turning it on hands the engine. */
export const NEXT_BC: NextFeature = {
  id: 'bc',
  title: 'Ball carrier',
  note: 'Stumbles, chained moves and change of pace.',
  ready: true,
  layer: { next: { bc: { enabled: true } } },
};
