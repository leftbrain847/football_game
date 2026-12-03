/** Career and memory settings. Every knob documented; change them here, not inline. */
import type { StatKey } from './stats';

export interface CareerConfig {
  /** A touchdown this long or longer is remembered even when it isn't his first (20 yards). */
  longScoreYds: number;
  /** A game is remembered when it beats his career best in one of these and reaches the floor. */
  bigGame: Partial<Record<StatKey, number>>;
  /** Moments kept per player; past this the oldest are dropped, so a long career can't grow a save without end (120). */
  maxMoments: number;
  /** Players one franchise can follow (24). */
  maxFollowed: number;
  /** Save budget for career data, bytes of JSON per game played from the hub (the size test holds it) (3000). */
  bytesPerGame: number;
}

export const DEFAULT_CAREER_CONFIG: CareerConfig = {
  longScoreYds: 20,
  bigGame: { py: 250, ry: 100, cy: 100, tk: 10, sk: 2, ik: 2, bt: 4 },
  maxMoments: 120,
  maxFollowed: 24,
  bytesPerGame: 3000,
};
