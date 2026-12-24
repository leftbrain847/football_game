import type { NextFeature } from './types';

/** Run defense (lane RF): what turning it on hands the engine. */
export const NEXT_RF: NextFeature = {
  id: 'rf',
  title: 'Run defense',
  note: 'Gap fits, force and spill, linebackers who shed.',
  ready: false,
  layer: { next: { rf: { enabled: true } } },
};
