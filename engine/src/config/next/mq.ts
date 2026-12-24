/** Running quarterback (lane MQ of docs/away/queue.md). Designed runs, scrambles and safer slides. Off by default: with `enabled` false nothing here is read. */
export interface NextMqConfig {
  enabled: boolean;
  feet: MqFeetConfig;
  escape: MqEscapeConfig;
}

/**
 * The engine's own passer moves off a rusher who has come free (`sim/next/mq_feet.ts`), where today he stands on his
 * drop until he is hit. Never a passer a person plays. Yards and yd/s; depths are behind the line.
 */
export interface MqFeetConfig {
  /** He moves only once his drop is over: this long after the snap, and slower than `droppedYdsPerS`. */
  fromMs: number;
  droppedYdsPerS: number;
  /** He feels a free rusher this near who is in front of him, and `behindShare` of it for one behind him. The best awareness adds `perAwareness` of it, the worst takes that off. */
  feelYds: number;
  behindShare: number;
  perAwareness: number;
  /** He picks again this often, in ms. */
  pickMs: number;
  /** How far ahead he looks when he picks a way out, in s, and how much of a rusher's own speed still carries him the way he was going by then. */
  lookS: number;
  carry: number;
  /** How hard he goes, as a share of his pocket speed (`qb.pocket`). */
  share: number;
  /** A way out is worth the room it leaves to the nearest free rusher, up to `roomYds`; a blocked man counts as this much further off. */
  roomYds: number;
  blockedYds: number;
  /** What a way out costs: any step at all, turning back on the way he was going, each yard deeper than he stands, and each yard past `wideYds` across. */
  cost: { step: number; turn: number; perYdDeeper: number; perYdWide: number };
  wideYds: number;
  /** He never picks a spot nearer the line than this, or deeper than this. */
  lineYds: number;
  deepestYds: number;
}

/**
 * The engine's own passer takes off when nobody comes open and a lane does: he runs for the line through it, may still
 * throw on the way, and is a runner once he crosses. In place of the old scramble, which ran sideways and lost yards.
 */
export interface MqEscapeConfig {
  /** An average runner looks for a lane from here on, in ms after the snap; the fastest this much sooner, the slowest this much later. A free rusher he feels makes him look at once (after his drop). */
  fromMs: number;
  perSpeedMs: number;
  /** The ways he looks, in degrees off straight upfield, to a spot this far past the line. */
  angles: number[];
  pastYds: number;
  /** The lane must miss every blocked man by this much, and beat every free defender to the end of it by `marginS`. */
  laneYds: number;
  marginS: number;
  /** A defender who isn't rushing is in coverage: he takes this long, in s, to see it and come. */
  coverS: number;
  /** Once he is off, he keeps going through a lane this share as wide, with this much less to spare, in s. */
  keepShare: number;
  keepS: number;
  /** How fast he runs it, as a share of his top speed. */
  speedShare: number;
}

export const DEFAULT_NEXT_MQ: NextMqConfig = {
  enabled: false,
  feet: {
    fromMs: 900, droppedYdsPerS: 1.5,
    feelYds: 4.5, behindShare: 0.55, perAwareness: 0.3,
    pickMs: 200, lookS: 0.45, carry: 0.6, share: 1,
    roomYds: 3.5, blockedYds: 1.5,
    cost: { step: 0.15, turn: 0.35, perYdDeeper: 0.5, perYdWide: 0.4 }, wideYds: 5,
    lineYds: 2, deepestYds: 10,
  },
  escape: { fromMs: 2700, perSpeedMs: 900, angles: [0, -12, 12, -24, 24, -36, 36, -48, 48], pastYds: 0.5, laneYds: 1.1, marginS: 0.1, coverS: 1.4, keepShare: 0.7, keepS: 0.4, speedShare: 0.85 },
};
