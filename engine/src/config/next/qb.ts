import { DEFAULT_BALL_PLACEMENT, type BallPlacementConfig } from './qb_placement';

/** Passing (lane QB of docs/away/queue.md). Touch, lob and bullet balls, body position and pressure. Off by default: with `enabled` false nothing here is read. */
export interface NextQbConfig {
  enabled: boolean;
  /** Accuracy from the passer's body at the throw (sim/next/qb_body.ts). With the feature on it replaces `qb.accuracy.onTheMove`. */
  body: ThrowBodyConfig;
  /** Where on his man the ball goes, and how high (sim/next/qb_placement.ts). */
  placement: BallPlacementConfig;
  /** The pump fake (sim/next/qb_pump.ts). */
  pump: PumpConfig;
  /** The engine's own passer moving in the pocket (sim/next/qb_feet.ts). */
  feet: PocketFeetConfig;
}

export interface PocketFeetConfig {
  enabled: boolean;
  /** The drop fits the play (`PassPlayDef.depth`; none = medium), the engine's own passer: yards deeper (+) or shorter (−) than the book's one drop. */
  drop: { short: number; medium: number; deep: number };
  /** He starts feeling the rush this long after the snap, and reads it again every `thinkMs`. */
  afterMs: number;
  thinkMs: number;
  /** A free rusher this near is felt; one still in a block only this near (yards, × his awareness: 1 ± `awareness` at the ends of the scale). */
  feelYds: number;
  blockedYds: number;
  awareness: number;
  /** A man moving away from him faster than this (yd/s) is not felt. */
  easingYdsPerS: number;
  /** He looks this far ahead, taking his own pace as `qb.pocket.speedShare` of `speedYdsPerS`. */
  leadS: number;
  speedYdsPerS: number;
  /** With this much room then he stands and throws; a move must win him `gainYds` more. */
  roomYds: number;
  gainYds: number;
  /** He stays within this of the ball's spot across the field, steps up no nearer the line than `upToYds` and backs up no deeper than `backToYds`. */
  boxYds: number;
  upToYds: number;
  backToYds: number;
}

export interface PumpConfig {
  /** His arm is going this long, in ms: a throw let go inside it is wild. */
  armMs: number;
  /** The least time from one pump to the next, in ms. */
  againMs: number;
  /** Chance an average zone defender whose break the throw would have been bites on the first pump. */
  chance: number;
  /** At most this many men bite on one pump: the nearest to the spot get the first look. */
  men: number;
  /** Each more pump of the down, the chance is multiplied by this. */
  repeat: number;
  /** A man who bites goes for the spot this long, in ms (from when he sees it), before he knows. */
  biteMs: number;
  /** What a defender's awareness is worth: his chance and his time lost are divided by 1 ± this at the ends of the scale. */
  awareness: number;
  /** Added to the miss (a share of its radius) for a throw while the arm is going. */
  wild: number;
}

/**
 * Every part adds to the miss radius (a share of it) and most pull the miss one way, so a player can learn each: on the
 * run the ball drifts the way he runs, across his body it dies short, off the back foot it sails, hit it flutters short.
 */
export interface ThrowBodyConfig {
  /** Slower than this he is standing on his feet, in yd/s. */
  setSpeedYdsPerS: number;
  /** Feet set this long is as set as he gets, in ms; the miss then shrinks by `setBonus` (less on the way there). */
  setMs: number;
  setBonus: number;
  /**
   * Running across the field: added per yd/s, `offHandPerYdPerS` more running away from his throwing arm (every passer
   * is right-handed). Running upfield: per yd/s past `stepUpYdsPerS` (a step up into the throw is free).
   */
  run: { perYdPerS: number; offHandPerYdPerS: number; driftPerYdPerS: number; stepUpYdsPerS: number };
  /** Throwing back against the way he runs across the field, per yd/s (scaled by how far back): added, and short. */
  across: { perYdPerS: number; shortPerYdPerS: number };
  /** Drifting back as he throws downfield, per yd/s: added; and long when a person is backing him up (his own drop only widens it). */
  backFoot: { perYdPerS: number; longPerYdPerS: number };
  /**
   * A rusher who gets to him before the ball is gone (where the rusher will be when it leaves his hand): all of it at
   * `nearYds`, none at `farYds`, `engagedShare` of it from a man still in a block or who has just missed the sack. On top of `qb.pressure.errorFactor`.
   */
  hit: { nearYds: number; farYds: number; engagedShare: number; error: number; short: number };
  /** The most the miss leans, as a share of its radius. */
  maxLean: number;
  /** The least of a part (its share added to the miss) that gives the throw its name. */
  namedFrom: number;
  /** What his awareness is worth: the added miss is divided by 1 ± this at the ends of the scale. */
  poise: number;
}

export const DEFAULT_NEXT_QB: NextQbConfig = {
  enabled: false,
  // Tuned so AI games keep today's box score (160 games each, off / on: 24.8 / 25.0 points, 64.2 / 64.2% completions,
  // 8.0 / 8.1 yards an attempt). A bigger set bonus (0.12) lifted every offense by 2.5 points: about 8 in 10 AI throws are set.
  body: {
    setSpeedYdsPerS: 1,
    setMs: 400,
    setBonus: 0.04,
    run: { perYdPerS: 0.05, offHandPerYdPerS: 0.025, driftPerYdPerS: 0.06, stepUpYdsPerS: 2 },
    across: { perYdPerS: 0.14, shortPerYdPerS: 0.1 },
    backFoot: { perYdPerS: 0.12, longPerYdPerS: 0.09 },
    hit: { nearYds: 1.2, farYds: 2.4, engagedShare: 0.5, error: 0.9, short: 0.5 },
    maxLean: 0.7,
    namedFrom: 0.12,
    poise: 0.3,
  },
  placement: DEFAULT_BALL_PLACEMENT,
  // Aimed away from the throw, then thrown as he recovers: against zone it beats holding the ball as long (cover 3 31% v 25%,
  // quarters 27% v 20%, fewer picks), against man it costs, and throwing on time beats both (1,400 seeded throws each).
  pump: { armMs: 300, againMs: 600, chance: 0.55, men: 2, repeat: 0.45, biteMs: 450, awareness: 0.5, wild: 0.6 },
  // Over 100 AI games each (off / on): 25.1 / 23.9 points, 64 / 64% complete, 8.0 / 7.7 yards an attempt, 1.9 / 2.1 sacks (with
  // next.ol on too: 25.7, 66%, 8.2, 2.2). He moves on 37% of dropbacks, and sacks come from 6 to 8 yards back instead of 7
  // nearly every time (94%). Holding the ball while he slid clear of a free man was tried and cost seven sacks a game.
  feet: { enabled: true, drop: { short: -1, medium: 0, deep: 0.9 }, afterMs: 900, thinkMs: 100, feelYds: 5, blockedYds: 3, awareness: 0.3, easingYdsPerS: 0.5, leadS: 0.6, speedYdsPerS: 8, roomYds: 3, gainYds: 0.25, boxYds: 5, upToYds: 3.5, backToYds: 9.5 },
};
