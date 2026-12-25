/** Star players (lane ST of docs/away/queue.md). Great players play differently, not only better. Off by default: with `enabled` false nothing here is read. */
import type { DiskRole } from '../disk';
import type { RatingKey } from '../ratings';

export const STAR_STYLES = ['power', 'burner', 'shifty', 'possession', 'hammer', 'ballHawk', 'closer'] as const;
export type StarStyle = (typeof STAR_STYLES)[number];

/** Who plays a style: his ratings' weighted average, plus his size, must reach `from`. */
export interface StarNeed {
  roles: readonly DiskRole[];
  /** Weights of his ratings (0-100); they should add up to 1. */
  ratings: Partial<Record<RatingKey, number>>;
  /** Added per pound over his role's usual weight (taken off under it). */
  perLb: number;
  /** The score he needs. Real starters sit around 50, the top tenth at each rating near 62. */
  from: number;
}

export interface NextStConfig {
  enabled: boolean;
  /** At most this many stars a side: the ones furthest over their mark, one of each style. */
  maxPerSide: number;
  styles: Record<StarStyle, StarNeed>;
  /**
   * Power back: the first man who has him, alone, doesn't bring him down while he is rolling. Counter: a second man
   * close by, a hit before he gets going, a dive at his legs, or a hammer.
   */
  power: {
    /** Rolling: at least this share of his top speed. */
    speedShare: number;
    /** A second free defender within this many yards of him makes it a gang tackle: he goes down. */
    helpYds: number;
    /** What is left of his speed after running through the man. */
    speedKeep: number;
    /** The man he ran through is out of it this long, ms. */
    stunMs: number;
  };
  /**
   * Burner: another gear once he is running as fast as he is trying to and headed upfield. Counter: make him turn or get in his way (a cut
   * drops him out of it), or keep a man deep.
   */
  burner: {
    /** At least this share of his top speed… */
    speedShare: number;
    /** …and this much of it straight upfield (the cosine of his angle off it). */
    upfieldCos: number;
    /** His top speed is multiplied by this while in the gear. */
    gear: number;
  };
  /**
   * Shifty: after a move that beats his man, the next one is ready sooner. Counter: a second man close by (contain him,
   * don't chase one at a time).
   */
  shifty: { cooldownFactor: number; helpYds: number };
  /**
   * Possession receiver: he wins the ball with a man on his back. Counter: play under him, between him and the passer.
   */
  possession: {
    /** Added to his score for the ball. */
    bonus: number;
    /** A defender at the ball this much nearer the passer than he is, in yards, takes the bonus away. */
    underYds: number;
  };
  /**
   * Hammer: running into the carrier square and at speed, he stops him where he is, and a power back too. Counter: make him
   * miss, since he is out of the play longer.
   */
  hammer: { /** His speed into the carrier. */ speedYps: number; squareCos: number; missStunFactor: number };
  /**
   * Ball hawk: with time to read a ball in the air he gets more of it (`bonus` on his score) and holds on more often.
   * Counter: a quick, hard throw, down before `airMs`.
   */
  ballHawk: { airMs: number; bonus: number; interceptChance: number };
  /**
   * Closer: left one on one, after a beat he gets off his block `shedFactor` times as often and comes off it faster.
   * A pass thrown with him free within `hurryYds` misses `hurryError` times as wide.
   * Counter: a double team, a quick throw, or a run at him (he is thinking pass: `runPower` in a run block).
   */
  closer: { afterS: number; shedFactor: number; burst: number; hurryYds: number; hurryError: number; runPower: number };
}

export const DEFAULT_NEXT_ST: NextStConfig = {
  enabled: false,
  maxPerSide: 2,
  styles: {
    power: { roles: ['RB', 'TE'], ratings: { strength: 1 }, perLb: 0.4, from: 59 },
    burner: { roles: ['WR', 'RB', 'TE'], ratings: { speed: 0.8, acceleration: 0.2 }, perLb: 0, from: 57 },
    shifty: { roles: ['RB', 'WR'], ratings: { elusiveness: 0.8, agility: 0.2 }, perLb: -0.1, from: 58 },
    possession: { roles: ['WR', 'TE'], ratings: { hands: 0.75, strength: 0.25 }, perLb: 0.1, from: 58 },
    hammer: { roles: ['LB', 'S', 'CB'], ratings: { tackling: 0.6, strength: 0.4 }, perLb: 0.2, from: 58 },
    ballHawk: { roles: ['CB', 'S', 'LB'], ratings: { coverage: 0.6, awareness: 0.4 }, perLb: 0, from: 58 },
    closer: { roles: ['DL', 'LB'], ratings: { passRush: 0.8, strength: 0.2 }, perLb: 0, from: 59 },
  },
  power: { speedShare: 0.7, helpYds: 3, speedKeep: 0.35, stunMs: 700 },
  burner: { speedShare: 0.92, upfieldCos: 0.9, gear: 1.08 },
  shifty: { cooldownFactor: 0.4, helpYds: 3 },
  possession: { bonus: 0.3, underYds: 0.75 },
  hammer: { speedYps: 3, squareCos: 0.2, missStunFactor: 1.8 },
  ballHawk: { airMs: 1000, bonus: 0.2, interceptChance: 0.45 },
  closer: { afterS: 1.5, shedFactor: 1.5, burst: 1.25, hurryYds: 4, hurryError: 1.25, runPower: -0.25 },
};
