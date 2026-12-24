import type { NextFeature } from './types';

/** Smarter offense (lane AO): what turning it on hands the engine. */
export const NEXT_AO: NextFeature = {
  id: 'ao',
  title: 'Smarter offense',
  note: 'The offense attacks what you give it.',
  ready: false,
  layer: { next: { ao: { enabled: true } } },
};
