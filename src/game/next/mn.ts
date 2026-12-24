import type { NextFeature } from './types';

/** Man and routes (lane MN): what turning it on hands the engine. */
export const NEXT_MN: NextFeature = {
  id: 'mn',
  title: 'Man and routes',
  note: 'Corners press and fight at the line; a jam costs the route, a beaten press opens a window.',
  ready: true,
  layer: { next: { mn: { enabled: true } } },
};
