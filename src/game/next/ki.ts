import type { NextFeature } from './types';

/** Kicking (lane KI): what turning it on hands the engine. */
export const NEXT_KI: NextFeature = {
  id: 'ki',
  title: 'Kicking',
  note: 'Hold to swing, slide to aim, let go in the gold. Every kick is drawn. Quick games also run kicks back; in franchise games you strike the kicks your staff calls.',
  ready: true,
  layer: { next: { ki: { enabled: true } } },
};
