import type { NextFeature } from './types';

/** At the line (lane PS): what turning it on hands the engine. */
export const NEXT_PS: NextFeature = {
  id: 'ps',
  title: 'At the line',
  note: 'Hot routes, protections and defensive shifts.',
  ready: false,
  layer: { next: { ps: { enabled: true } } },
};
