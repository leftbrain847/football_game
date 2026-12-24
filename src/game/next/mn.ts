import type { NextFeature } from './types';

/** Man and routes (lane MN): what turning it on hands the engine. */
export const NEXT_MN: NextFeature = {
  id: 'mn',
  title: 'Man and routes',
  note: 'Corners press and fight at the line. Good route runners break sharply and sell it, sit down in a zone, run away from a man, and work back to you when you leave the pocket.',
  ready: true,
  layer: { next: { mn: { enabled: true } } },
};
