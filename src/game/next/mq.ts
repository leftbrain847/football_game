import type { NextFeature } from './types';

/** Running quarterback (lane MQ): what turning it on hands the engine. */
export const NEXT_MQ: NextFeature = {
  id: 'mq',
  title: 'Running quarterback',
  note: 'Their passer moves off a free rusher: he steps up, slides or gives ground instead of standing there.',
  ready: true,
  layer: { next: { mq: { enabled: true } } },
};
