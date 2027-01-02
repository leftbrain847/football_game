/** The core plays the full-play test offers, by the engine's ids. */
import type { FullPlay } from './session';

export const FULL_PLAYS: readonly FullPlay[] = [
  { id: 'mesh', words: 'Mesh', kind: 'pass' },
  { id: 'stick', words: 'Stick', kind: 'pass' },
  { id: 'fourVerticals', words: 'Four verticals', kind: 'pass' },
  { id: 'insideZone', words: 'Inside zone', kind: 'run' },
  { id: 'toss', words: 'Toss', kind: 'run' },
];
