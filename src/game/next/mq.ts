import type { NextFeature } from './types';

/** Running quarterback (lane MQ): what turning it on hands the engine. */
export const NEXT_MQ: NextFeature = {
  id: 'mq',
  title: 'Running quarterback',
  note: 'He escapes through a lane with his eyes up, and slides or steps out before the hit.',
  ready: true,
  layer: { next: { mq: { enabled: true } } },
};

/** Said when a quarterback run is called after its feature was switched off. */
export const MQ_OFF = 'That play is switched off';
