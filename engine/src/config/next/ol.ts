import type { OffenseRole } from '../disk';
import { DEFAULT_OL_HANDS, type OlHandsConfig } from './ol_hands';
import { DEFAULT_OL_RUSH, type OlRushConfig } from './ol_rush';

/** Pocket and rush (lane OL of docs/away/queue.md). A pocket with a shape, stunts and rush moves. Off by default: with `enabled` false nothing here is read. */
export interface NextOlConfig {
  enabled: boolean;
  pocket: OlPocketConfig;
  chip: OlChipConfig;
  pickup: OlPickupConfig;
  /** Moves with counters, stunts and late blitzes. */
  rush: OlRushConfig;
  /** What a stalled rusher does (needs `rush`). */
  hands: OlHandsConfig;
}

/**
 * The pocket's shape (`sim/next/ol_pocket.ts`), on a pass while the passer holds the ball. The widest rusher on each side
 * rushes the corner and his blocker kicks out and rides him round the arc; everyone inside holds a firm wall. Yards
 * across are from the ball's spot, depths behind the line.
 */
export interface OlPocketConfig {
  /** A side's widest rusher is an edge only this far from the ball or further, at the snap. */
  edgeFromYds: number;
  /** The kick slide: the blocker on an edge sets this much wider than he lined up, this deep, then mirrors: `cushionYds` inside where his man will be in `leadS` seconds, and meets him once he is within `punchYds`. Any pass blocker keeps his chest to his man from `faceYds` away. */
  set: { outYds: number; depthYds: number; leadS: number; cushionYds: number; punchYds: number; faceYds: number };
  /** Against an edge a person plays, who may go anywhere, the blocker keeps between him and the passer, this far from the passer (nearer once the man is), looking `set.leadS` ahead. */
  personYds: number;
  /** The free edge's way to the corner: this far outside where he lined up, until he is `turnDepthYds` deep. An end with a blitzer outside him crashes the gap `crashAtYds` from the ball, down to `crashDepthYds`. */
  rush: { outYds: number; turnDepthYds: number; crashAtYds: number; crashDepthYds: number };
  /** The top of the arc: where a blocked edge is ridden to. A better rusher bends it tighter, by `perPowerYds` of width per point of the matchup. */
  corner: { outYds: number; depthYds: number; perPowerYds: number; minOutYds: number };
  /** How fast he is ridden there, in yd/s: `base + perPower · matchup`, held between `min` and `max`. */
  arc: { baseYdsPerS: number; perPowerYdsPerS: number; minYdsPerS: number; maxYdsPerS: number };
  /** Getting off the block: the edge's chance × this while he's ridden round (the corner is where games are won)… */
  edgeShedFactor: number;
  /** The wall inside: its chance to get off × `shedFactor`, its push toward the passer × `pushFactor`, and only this share of it across (the lanes stay). */
  inside: { shedFactor: number; pushFactor: number; squeezeShare: number };
  /**
   * What the passer's depth does to a blocked edge. Stepped up past him (by `slackYds`; less than 0 = nearly level): he is ridden on by and has to come back round, so
   * his chance to get off × `pastShedFactor` and his way back × `pastSpeedFactor`. Drifted deeper than `deepFromYds`: the corner is short, so his
   * chance to get off grows by `deepShedPerYd` a yard, up to × `maxShedFactor`.
   */
  depth: { slackYds: number; pastShedFactor: number; pastSpeedFactor: number; deepFromYds: number; deepShedPerYd: number; maxShedFactor: number };
  /** A man still blocked who reaches round for the passer: his chance × `insideFactor` in the wall, × `pastFactor` for an edge the passer has stepped up past. */
  reach: { insideFactor: number; pastFactor: number };
  /** Stepping up out of an edge's arms: against a passer climbing at `fromYdsPerS` or more, a free edge who is no more than `levelYds` in front of him gets him with only `factor` of his chance (a miss leaves him stumbling, as any missed sack does). */
  dodge: { fromYdsPerS: number; levelYds: number; factor: number };
  /** Off his block an edge comes at this speed, in yd/s (he was already running round the arc). The engine's own passer feels an edge only within `feelYds` (he comes from the side, not in front of him). */
  edge: { burstYdsPerS: number; feelYds: number };
  /**
   * The engine's own passer climbs the pocket (a person's never moves by himself): from `afterMs`, with an edge within `edgeYds` of him and no more than `levelYds` in front and at least `roomYds` clear in front, up to `toDepthYds` behind the line, at `share` of his pocket speed.
   */
  climb: { enabled: boolean; afterMs: number; edgeYds: number; levelYds: number; roomYds: number; toDepthYds: number; share: number };
}

/**
 * Chips (`sim/next/ol_chip.ts`): on a pass, a back or tight end near an edge rusher his tackle can't be trusted with bumps
 * him on the way out. It costs the chipper time on his route, so only a man late in the progression is asked, one per edge.
 */
export interface OlChipConfig {
  enabled: boolean;
  /** Who may chip, first choice first. */
  roles: OffenseRole[];
  /** The first this many reads are never asked. */
  keepReads: number;
  /** An edge gets help when his matchup with his blocker (rusher minus block) is this good or better, or when nobody has him. */
  fromMatchup: number;
  /** The chipper lines up within this many yards of him across, and gives up on the chip after `giveUpMs`. */
  reachYds: number;
  giveUpMs: number;
  /** A chip lands within both bodies + this, in yards. */
  marginYds: number;
  /** What it does: the edge at `speedFactor` for `slowMs`, his chance to get off × `shedFactor` for `steadyMs`; a heavier chipper does more (`perMass` per unit of weight between them). */
  slowMs: number;
  speedFactor: number;
  steadyMs: number;
  shedFactor: number;
  perMass: number;
}

/**
 * Blitz pickup (`sim/next/ol_pickup.ts`): a defender the line wasn't counting on who comes at the passer (a man you steer, mostly)
 * is seen and taken by a spare lineman, else by a back still in the backfield, who gives up his route for it.
 */
export interface OlPickupConfig {
  enabled: boolean;
  /** Coming: closing on the passer at `closingYdsPerS` or more, and at that speed no more than `watchS` seconds from the line (or past it). */
  watchS: number;
  closingYdsPerS: number;
  /** …and his way is at the passer: within this cosine of it. */
  straightCos: number;
  /** How long he has to be coming before the blocker sees it, for an average man (no time at all for a rusher the line could count before the snap and has nobody for); `perAwareness` off it at 100 awareness (added at 0). */
  seeMs: number;
  perAwarenessMs: number;
  /** Who may leave his route for it, and from how far: he has to be behind the line, within `reachYds` of the man's way to the passer, and able to cut him off in time (else he stays the passer's outlet). */
  backRoles: OffenseRole[];
  reachYds: number;
  /** A man who has stopped coming (pulled out, or let go) is left alone after this long, and a back goes back to his route. */
  graceMs: number;
  /** A pickup blocker cuts him off this far in front of the passer or further, looking along his way every `stepYds` and counting on `armShare` of the two bodies' reach. */
  guardYds: number;
  stepYds: number;
  armShare: number;
}

export const DEFAULT_NEXT_OL: NextOlConfig = {
  enabled: false,
  pocket: {
    edgeFromYds: 2.8,
    set: { outYds: 0.9, depthYds: 3, leadS: 0.35, cushionYds: 1, punchYds: 1.9, faceYds: 6 },
    personYds: 4,
    rush: { outYds: 0.9, turnDepthYds: 3, crashAtYds: 2.2, crashDepthYds: 1 },
    corner: { outYds: 3.3, depthYds: 7.8, perPowerYds: 0.8, minOutYds: 2.2 },
    arc: { baseYdsPerS: 2.1, perPowerYdsPerS: 1, minYdsPerS: 0.8, maxYdsPerS: 3.4 },
    edgeShedFactor: 0.9,
    inside: { shedFactor: 0.7, pushFactor: 0.6, squeezeShare: 0.35 },
    depth: { slackYds: -0.2, pastShedFactor: 0.2, pastSpeedFactor: 0.45, deepFromYds: 7.6, deepShedPerYd: 2.4, maxShedFactor: 8 },
    reach: { insideFactor: 0.35, pastFactor: 0.3 },
    dodge: { fromYdsPerS: 1.5, levelYds: 0.7, factor: 0.25 },
    edge: { burstYdsPerS: 6, feelYds: 4.05 },
    climb: { enabled: true, afterMs: 1700, edgeYds: 3.8, levelYds: 1.2, roomYds: 2.4, toDepthYds: 4.6, share: 0.7 },
  },
  chip: {
    enabled: true, roles: ['RB', 'TE'], keepReads: 2, fromMatchup: 0.12, reachYds: 4.5, giveUpMs: 1100, marginYds: 0.25,
    slowMs: 650, speedFactor: 0.45, steadyMs: 1600, shedFactor: 0.45, perMass: 0.15,
  },
  pickup: { enabled: true, watchS: 0.9, closingYdsPerS: 2.5, straightCos: 0.94, seeMs: 250, perAwarenessMs: 200, backRoles: ['RB'], reachYds: 5, graceMs: 300, guardYds: 1.6, stepYds: 0.5, armShare: 0.7 },
  rush: DEFAULT_OL_RUSH,
  hands: DEFAULT_OL_HANDS,
};
