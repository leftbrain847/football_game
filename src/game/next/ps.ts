import type { NextFeature } from './types';

/** At the line (lane PS): what turning it on hands the engine. */
export const NEXT_PS: NextFeature = {
  id: 'ps',
  title: 'At the line',
  note: 'Before your pass: flick a receiver for a hot route (a back, straight back: he blocks), flick your line to slide it, tap a linebacker to name the Mike. On defense: the d-pad shifts the line, presses or backs off, and its middle shows blitz.',
  ready: true,
  layer: { next: { ps: { enabled: true } } },
};
