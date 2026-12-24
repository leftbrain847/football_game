import type { NextFeature } from './types';

/** Live ball (lane BL): what turning it on hands the engine. */
export const NEXT_BL: NextFeature = {
  id: 'bl',
  title: 'Live ball',
  note: 'Loose balls, tips and bounces that anyone can win.',
  ready: false,
  layer: { next: { bl: { enabled: true } } },
};
