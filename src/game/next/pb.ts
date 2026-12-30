import type { NextFeature } from './types';

/** New plays (lane PB): what turning it on hands the engine. */
export const NEXT_PB: NextFeature = {
  id: 'pb',
  title: 'New plays',
  note: 'Read option, RPOs, screens, jet sweep, end-around, reverse and play-action shots in the picker.',
  ready: true,
  layer: { next: { pb: { enabled: true, farSnap: true } } },
};
