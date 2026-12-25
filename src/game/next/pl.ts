import type { NextFeature } from './types';

/** Playtest fixes (lane PL): drawing only, so its engine layer changes nothing but its own switch. */
export const NEXT_PL: NextFeature = {
  id: 'pl',
  title: 'See the catch',
  note: 'While your pass is in the air the camera shows the receiver and where the ball comes down.',
  ready: true,
  layer: { next: { pl: { enabled: true } } },
};
