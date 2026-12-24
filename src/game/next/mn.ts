import type { NextFeature } from './types';

/** Man and routes (lane MN): what turning it on hands the engine. */
export const NEXT_MN: NextFeature = {
  id: 'mn',
  title: 'Man and routes',
  note: 'Press, trail and sharper breaks.',
  ready: false,
  layer: { next: { mn: { enabled: true } } },
};
