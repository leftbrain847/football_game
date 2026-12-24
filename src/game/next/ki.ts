import type { NextFeature } from './types';

/** Kicking (lane KI): what turning it on hands the engine. */
export const NEXT_KI: NextFeature = {
  id: 'ki',
  title: 'Kicking',
  note: 'A kick meter, and kicks you can see.',
  ready: false,
  layer: { next: { ki: { enabled: true } } },
};
