import type { NextFeature } from './types';

/** Run blocking (lane RU): what turning it on hands the engine. */
export const NEXT_RU: NextFeature = {
  id: 'ru',
  title: 'Run blocking',
  note: 'Double teams climb to the linebackers, pullers kick out, receivers block downfield.',
  ready: true,
  layer: { next: { ru: { enabled: true } } },
};
