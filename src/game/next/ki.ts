import type { NextFeature } from './types';

/** Kicking (lane KI): what turning it on hands the engine. */
export const NEXT_KI: NextFeature = {
  id: 'ki',
  title: 'Kicking',
  note: 'Kick on fourth down: hold to swing, slide to aim. Every kick is drawn. Not in franchise games yet.',
  ready: true,
  layer: { next: { ki: { enabled: true } } },
};
