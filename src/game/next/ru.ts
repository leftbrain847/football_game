import type { NextFeature } from './types';

/** Run blocking (lane RU): what turning it on hands the engine. */
export const NEXT_RU: NextFeature = {
  id: 'ru',
  title: 'Run blocking',
  note: 'Double teams that climb, second-level blocks, cutbacks.',
  ready: false,
  layer: { next: { ru: { enabled: true } } },
};
