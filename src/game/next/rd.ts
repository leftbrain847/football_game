import type { NextFeature } from './types';

/** Reading the play (lane RD): what turning it on hands the engine. */
export const NEXT_RD: NextFeature = {
  id: 'rd',
  title: 'Reading the play',
  note: 'Clearer cues for who is open and where to go.',
  ready: false,
  layer: { next: { rd: { enabled: true } } },
};
