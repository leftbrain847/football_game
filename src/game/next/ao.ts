import type { NextFeature } from './types';

/** Smarter offense (lane AO): what turning it on hands the engine. */
export const NEXT_AO: NextFeature = {
  id: 'ao',
  title: 'Smarter offense',
  note: 'Finds what you keep calling, sets plays up, takes shots and runs a two-minute drill.',
  ready: true,
  layer: { next: { ao: { enabled: true } } },
};
