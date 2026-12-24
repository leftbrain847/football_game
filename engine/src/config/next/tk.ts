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

export interface NextTkConfig {
  enabled: boolean;
  grip: TkGripConfig;
  hit: TkHitConfig;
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
};
