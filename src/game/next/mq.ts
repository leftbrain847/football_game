import type { NextFeature } from './types';

/** Running quarterback (lane MQ): what turning it on hands the engine. */
export const NEXT_MQ: NextFeature = {
  id: 'mq',
  title: 'Running quarterback',
  note: 'Designed runs, scrambles and safer slides.',
  ready: false,
  layer: { next: { mq: { enabled: true } } },
};
