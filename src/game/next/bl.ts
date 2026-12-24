import type { NextFeature } from './types';

/** Live ball (lane BL): what turning it on hands the engine. */
export const NEXT_BL: NextFeature = {
  id: 'bl',
  title: 'Live ball',
  note: 'A fumble bounces and rolls until somebody dives, scoops or falls on it.',
  ready: true,
  layer: { next: { bl: { enabled: true } } },
};
