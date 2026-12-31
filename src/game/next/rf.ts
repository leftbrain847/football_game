import type { NextFeature } from './types';

/** Run defense (lane RF): what turning it on hands the engine. */
export const NEXT_RF: NextFeature = {
  id: 'rf',
  title: 'Run defense',
  note: 'Every gap has a man, the edge turns the ball in, linebackers read and scrape, and a safety fills late, inside the corner on a run outside.',
  ready: true,
  // `cornerNearGoal` goes with `corners`: the sooner corner alone lets a toss to the edge score from the 2 nearly every time.
  layer: { next: { rf: { enabled: true, alley: { enabled: true, corners: true, hip: true }, edge: { cornerNearGoal: true } } } },
};
