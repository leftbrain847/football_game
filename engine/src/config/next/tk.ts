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

export interface NextTkConfig {
  enabled: boolean;
  grip: TkGripConfig;
}

export const DEFAULT_NEXT_TK: NextTkConfig = {
  enabled: false,
  // Measured 2026-12-23, off → on. 100 full AI games with franchise line-ups: 4.31 → 4.49 yd a carry, 7.98 → 8.21 yd an
  // attempt, 25.1 → 26.0 points and 16.9 → 18.7 broken tackles a team. 1,000 snaps of each kind at All-Pro, run realism
  // at 1×: engine carriers 4.90 → 4.94 yd a carry and 10.97 → 11.08 a catch, a scripted person 6.44 → 6.54 and 11.45 →
  // 11.62. Nearly half the tackles become a wrap (a second man arrives in about half of those on runs, a third on
  // catches), held 200–500 ms. Flicking the truck in every wrap is worth 0.3 yd a carry more.
  grip: {
    perStrength: 0.6, perTackling: 0.4, perWeight: 0.25, perSpeed: 0.8, evenSpeed: 0.75, fromBehind: 0.35,
    holdMs: 150, perEdgeMs: 500, spreadMs: 300, minMs: 150, maxMs: 1100,
    slow: 0.18, perEdgeSlow: 0.2, minSlow: 0.1, maxSlow: 0.4, helperSlow: 0.5, biteMs: 100,
    escape: 0.05, perEdgeEscape: 0.15, maxEscape: 0.25,
    helpReachYds: 0.3, helpMs: 150, maxHolders: 4, stripPerHelper: 0.15,
    moves: ['truck', 'stiffArm', 'spin', 'protect'], moveFactor: 0.25, failMs: 100,
    closeYps: 4,
  },
};
