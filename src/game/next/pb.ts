import type { NextFeature } from './types';

/** New plays (lane PB): what turning it on hands the engine. */
export const NEXT_PB: NextFeature = {
  id: 'pb',
  title: 'New plays',
  note: 'Read option and RPOs in the picker: read one man, then give, keep or throw.',
  ready: true,
  layer: { next: { pb: { enabled: true } } },
};
