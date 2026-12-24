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
  grip: {
    perStrength: 0.6, perTackling: 0.4, perWeight: 0.25, perSpeed: 0.8, evenSpeed: 0.75, fromBehind: 0.35,
    holdMs: 200, perEdgeMs: 400, spreadMs: 250, minMs: 150, maxMs: 1100,
    slow: 0.3, perEdgeSlow: 0.15, minSlow: 0.12, maxSlow: 0.5, helperSlow: 0.5, biteMs: 200,
    escape: 0.04, perEdgeEscape: 0.12, maxEscape: 0.3,
    helpReachYds: 0.45, helpMs: 150, maxHolders: 4, stripPerHelper: 0.15,
    moves: ['truck', 'stiffArm', 'spin', 'protect'], moveFactor: 0.4, failMs: 100,
    closeYps: 4,
  },
};
