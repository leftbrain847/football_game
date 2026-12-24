import type { NextFeature } from './types';

/** New plays (lane PB): what turning it on hands the engine. */
export const NEXT_PB: NextFeature = {
  id: 'pb',
  title: 'New plays',
  note: 'RPOs, screens, jet sweeps and read option.',
  ready: false,
  layer: { next: { pb: { enabled: true } } },
};
