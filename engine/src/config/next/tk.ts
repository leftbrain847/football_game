/** Tackling (lane TK of docs/away/queue.md). Gang tackles, wraps, drags and big hits. Off by default: with `enabled` false nothing here is read. */
import type { MoveKind } from '../moves';

/**
 * The wrap (`sim/next/tk_grip.ts`): a tackle that lands on a free, upright carrier no longer always ends the play at
 * once. The tackler holds on, slows him and is dragged; the carrier goes down when the hold's time is up, when help
 * arrives, or he tears loose. `edge` is the carrier's strength, weight and run against the tackler's (about −1.5…1.5; 0 = even).
 */
export interface TkGripConfig {
  /** `edge` weights: per rating delta (−1…1) of strength (carrier less tackler) and of the tackler's tackling… */
  perStrength: number;
  perTackling: number;
  /** …per `body.lbPerUnit` the carrier outweighs him… */
  perWeight: number;
  /** …per share of his top speed the carrier brings (0…1), against `evenSpeed`… */
  perSpeed: number;
  evenSpeed: number;
  /** …and for a tackler hanging on from straight behind (0 beside him or in front). */
  fromBehind: number;
  /** How long he stays up, ms: `holdMs` + `perEdgeMs` × edge ± `spreadMs` (a seeded roll). Under `minMs` he goes down at once, as before. */
  holdMs: number;
  perEdgeMs: number;
  spreadMs: number;
  minMs: number;
  maxMs: number;
  /** His top speed while held: `slow` + `perEdgeSlow` × edge, kept between `minSlow` and `maxSlow`; a second man on him multiplies it by `helperSlow`. */
  slow: number;
  perEdgeSlow: number;
  minSlow: number;
  maxSlow: number;
  helperSlow: number;
  /** The hold bites over this long (ms), so he is dragged to a crawl, not stopped dead. */
  biteMs: number;
  /** Chance he tears loose when the hold's time is up and no help came: `escape` + `perEdgeEscape` × edge, at most `maxEscape`. */
  escape: number;
  perEdgeEscape: number;
  maxEscape: number;
  /** A defender who gets this close past touching (yd) to a held carrier joins the tackle; he is down within `helpMs`. */
  helpReachYds: number;
  helpMs: number;
  maxHolders: number;
  /** Each man past the first on him multiplies the fumble chance by 1 + this. */
  stripPerHelper: number;
  /** Moves he can still make in a man's arms, each at `moveFactor` of its usual chance; a failed one brings him down within `failMs`. */
  moves: MoveKind[];
  moveFactor: number;
  failMs: number;
  /** The holder closes to touching at this speed, yd/s. */
  closeYps: number;
}

/** Wrap or big hit (`sim/next/tk_hit.ts`). `power` is 0–1. */
export interface TkHitConfig {
  /** Closing speed along the line between them, yd/s: no power at `fromYps`, full at `fullYps`; his own run at him must be `ownYps` or more. */
  fromYps: number;
  fullYps: number;
  ownYps: number;
  /** Power lost per `body.lbPerUnit` the carrier outweighs him, gained per strength delta (−1…1). */
  perWeight: number;
  perStrength: number;
  /** An engine-run defender's own odds of calling a hit: its log odds move by `lean` × (power − `evenPower`). */
  lean: number;
  evenPower: number;
  /** A called hit with less power than this at contact is a wrap. */
  minPower: number;
  /** It holds this many times as often as a wrap run straight at him, less `offLoss` × (1 − the cosine off his line), never under `minChance`. */
  chance: number;
  offLoss: number;
  /** …and less this per `body.lbPerUnit` the carrier outweighs him: the small man bounces off. */
  bouncePerWeight: number;
  minChance: number;
  /** A whiff keeps him out this many times as long as a missed wrap (`yac.tackle.missStunMs`). */
  whiffStunFactor: number;
  /** The fumble chance: × (1 + `jar` × power) on a hit, × `wrapJar` on a wrap (his arms are round him, not on the ball). */
  jar: number;
  wrapJar: number;
  /** A man who joins a tackle with this much power ends it on the spot, and jars the ball as a hit would. */
  finishPower: number;
}

/** Ankle tackles (`sim/next/tk_trip.ts`). The dive's own reach, chance and time on the turf are `yac.tackleStyle.dive`'s. */
export interface TkTripConfig {
  /** An engine-run defender out of arm's reach but inside a dive's leaves his feet when the carrier runs at `carrierYps` or more… */
  carrierYps: number;
  /** …he is chasing straight from behind (the cosine between his way to the carrier and the carrier's run is at least this)… */
  fromBehindCos: number;
  /** …he is slower along that line by at least this, yd/s: he will never get there on his feet… */
  slowerYps: number;
  /** …and no other free defender is ahead of the carrier within this many yards: he is the last chance. */
  helpYds: number;
  /** Such a dive gets there this many times as often as a dive he had lined up. */
  landFactor: number;
  /** Chance a dive that got there only clips him: this from arm's reach, plus `perStretch` at full length. */
  chance: number;
  perStretch: number;
  /** How hard the clip is on his balance (0 a brush, 1 his legs taken; `next.bc.stumble`). */
  severity: number;
}

/** In the grasp (`sim/next/tk_sack.ts`): what a sack that lands does. `edge` as in `TkGripConfig`, the passer's. */
export interface TkSackConfig {
  /** How long he stays up with a man on him, ms: `holdMs` + `perEdgeMs` × edge ± `spreadMs`; under `minMs` he is down at once, as before. */
  holdMs: number;
  perEdgeMs: number;
  spreadMs: number;
  minMs: number;
  maxMs: number;
  /** Hit with this much power (`hitPower`) he is down on the spot. */
  hitPower: number;
  /** His top speed meanwhile is multiplied by this. */
  slow: number;
  /** Chance he shakes a lone man off when the time is up: `escape` + `perEdgeEscape` × edge, at most `maxEscape`. */
  escape: number;
  perEdgeEscape: number;
  maxEscape: number;
  /** Throwing with a man on him: the chance his arm is hit, which is the sack, the strip `armStrip` times likelier. */
  armHit: number;
  armStrip: number;
  /** The ball out as he goes down: a tackle's fumble chance (`yac.fumbles`) × `stripFactor`, × `blindFactor` from behind him, × a hit's jar, at most `maxStrip`. */
  stripFactor: number;
  blindFactor: number;
  maxStrip: number;
}

export interface NextTkConfig {
  enabled: boolean;
  grip: TkGripConfig;
  hit: TkHitConfig;
  sack: TkSackConfig;
  trip: TkTripConfig;
}

export const DEFAULT_NEXT_TK: NextTkConfig = {
  enabled: false,
  // Measured 2026-12-23 on 100 full AI games with franchise line-ups, wraps and hits together, off → on: 4.31 → 4.37 yd
  // a carry, 7.98 → 8.32 yd an attempt, 25.1 → 26.3 points, 16.9 → 18.5 broken tackles and 0.47 → 0.33 lost fumbles a
  // team (a hundred games is about ±0.1 yd a carry). An even match is dragged at a crawl; the yards go to the strong.
  grip: {
    perStrength: 0.6, perTackling: 0.4, perWeight: 0.25, perSpeed: 0.8, evenSpeed: 0.75, fromBehind: 0.35,
    holdMs: 100, perEdgeMs: 500, spreadMs: 300, minMs: 150, maxMs: 1100,
    slow: 0.1, perEdgeSlow: 0.2, minSlow: 0.05, maxSlow: 0.3, helperSlow: 0.5, biteMs: 100,
    escape: 0.05, perEdgeEscape: 0.15, maxEscape: 0.25,
    helpReachYds: 0.3, helpMs: 150, maxHolders: 4, stripPerHelper: 0.15,
    moves: ['truck', 'stiffArm', 'spin', 'protect'], moveFactor: 0.25, failMs: 100,
    closeYps: 4,
  },
  // Measured on 4,000 snaps of each kind, all 15 playbook plays in turn, at ten times the fumble chance so fumbles can be
  // counted (2026-12-23): 13% of the tackles on runs and 6–7% on catches end in a hit (a second man's included). Fumbles
  // a tackle, off → on: runs 16.8 → 16.4% (engine carrier) and 15.7 → 16.7% (a person's), catches 18.8 → 16.3% and
  // 15.4 → 12.4%. Plays that end in more hits run a little higher. engine/test/next/tkHit.test.ts holds it.
  hit: {
    fromYps: 4, fullYps: 13, ownYps: 2.5, perWeight: 0.12, perStrength: 0.15,
    lean: 4, evenPower: 0.55, minPower: 0.3,
    chance: 1, offLoss: 0.7, bouncePerWeight: 0.08, minChance: 0.4, whiffStunFactor: 1.3,
    jar: 1.2, wrapJar: 0.83, finishPower: 0.6,
  },
  // Measured on 6,000 third-and-9 passes (the playbook's in turn) with the engine's passer (2026-12-23), off → on: sacks 12.3 → 12.1% of snaps
  // for the same 7.1 yd; about half are held for a moment first, one in thirty of those shakes free; the ball comes out
  // on 11% of sacks (never before) and the defense gets it on 6%. How often it should is a judgment, not a sourced target.
  sack: {
    holdMs: 400, perEdgeMs: 250, spreadMs: 200, minMs: 150, maxMs: 700, hitPower: 0.6, slow: 0.08,
    escape: 0.16, perEdgeEscape: 0.12, maxEscape: 0.3,
    armHit: 0.45, armStrip: 1.5, stripFactor: 5, blindFactor: 1.4, maxStrip: 0.35,
  },
  // Measured on 1,000 runs from a team's own 20 at the engine's defaults, run realism at 1× (2026-12-23), off → on: held
  // straight upfield 13.49 → 13.69 yd a carry and 23.0 → 23.1% of runs over 20 yd; weaving 8.19 → 8.07; engine carriers
  // 6.63 → 6.60. A dive on 3–6% of runs, a trip on 2–5%. (Anyone out of reach diving gave free long runs: 40+ from none
  // to one run in ten.)
  trip: { carrierYps: 5, fromBehindCos: 0.6, slowerYps: 0.2, helpYds: 5, landFactor: 0.7, chance: 0.35, perStretch: 0.4, severity: 0.6 },
};
