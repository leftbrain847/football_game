/**
 * At the line (lane PS of docs/away/queue.md): protections, the Mike and defensive shifts, called with the `lineCall`
 * input before the snap. Off by default: with `enabled` false nothing here is read. On, a snap with no call plays
 * exactly as it does off, but for the blitz tell (`tell`) against a person's offense. Logic: `sim/next/ps_line.ts`.
 */
export interface NextPsConfig {
  enabled: boolean;
  /** Your protection. */
  protect: {
    /** Slide: every lineman takes the man this many yards further toward the slide (a line split is 1.6). */
    slideYds: number;
    /** With a Mike named, a linebacker who blitzes from elsewhere (not the slide's side) is seen this late, ms after the snap. */
    lateMs: number;
    /** The named Mike is met square: his chance to get off the block is scaled by this. */
    mikeShedFactor: number;
    /** With the right Mike named (he does come), everyone up front knows his man: the other rushers' chances are scaled by this. */
    countShedFactor: number;
    /** ... and with a Mike who doesn't come, everyone's eyes were on him: the rushers' chances are scaled by this. */
    missShedFactor: number;
    /** A back or tight end kept in with nobody to block lets himself out on a route this long after the snap, ms, ... */
    releaseMs: number;
    /** ... this one from the route library. */
    releaseRouteId: string;
  };
  /** Your defensive line slides this far across the ball, yards. */
  shiftYds: number;
  /** Corners: how far off the ball they line up when told to press or to back off, yards (scaled near the goal). */
  corners: { pressYds: number; offYds: number };
  /**
   * Hands on at the snap: a pressing corner within `reachYds` of a receiver holds him at the line `jamMs` at `win` odds
   * (plus `perEdge` per point of his coverage over the receiver's route running) and, being on him, reads his cuts in
   * `readShare` of his usual time for `stickMs`; lose it and the corner is the one slowed, `lostMs`. Left to the
   * man-coverage feature (`next.mn`) while that is on.
   */
  press: { reachYds: number; win: number; perEdge: number; jamMs: number; readShare: number; stickMs: number; lostMs: number };
  /** Showing blitz: this many linebackers walk up to `depthYds` off the ball, `gapYds` either side of it; who really comes is the call's. */
  show: {
    count: number;
    depthYds: number;
    gapYds: number;
    /** One who isn't coming sells it this long after the snap before he gets going, ms: the space behind him is open. */
    sellMs: number;
    /** An engine-run offense that sees it keeps its back in to block this often on a pass, ... */
    keepBack: number;
    /** ... less so with an aware passer: this much per point of awareness edge (-1 to 1). */
    perAwareness: number;
  };
  /**
   * The hard count (`hardCount`): each lineman, and a linebacker up at the line within `boxYds` of the ball, jumps at `jump` odds (less
   * `perAwareness` a point of his awareness edge), `again` as often at the next count of the same snap, `max` counts a
   * snap. He is over the line (`overYds`) for `jumpMs` before he gets back; snapped then, or within `backMs`, he is off
   * balance `offBalanceMs` (no block starts on him for `looseMs`), and offside where flags are on. Nobody jumps: they are sitting on the snap, and their
   * chances to get off a block are scaled by `satShedFactor` that play.
   */
  count: { jump: number; boxYds: number; perAwareness: number; again: number; max: number; jumpMs: number; overYds: number; backMs: number; offBalanceMs: number; looseMs: number; satShedFactor: number };
  /**
   * The tell: against a person's offense, a linebacker who will blitz walks up (`show.depthYds`) before the snap this
   * often (less often the more aware he is), and one who won't walks up `bluff` of the time. Something to read.
   */
  tell: { blitz: number; bluff: number; perAwareness: number };
}

export const DEFAULT_NEXT_PS: NextPsConfig = {
  enabled: false,
  protect: { slideYds: 1.6, lateMs: 550, mikeShedFactor: 0.4, countShedFactor: 0.75, missShedFactor: 1.5, releaseMs: 2200, releaseRouteId: 'flat' },
  shiftYds: 0.8,
  corners: { pressYds: 2.8, offYds: 9 },
  press: { reachYds: 4.5, win: 0.8, perEdge: 0.3, jamMs: 600, readShare: 0.15, stickMs: 2500, lostMs: 300 },
  show: { count: 2, depthYds: 1.8, gapYds: 1.6, sellMs: 400, keepBack: 0.35, perAwareness: 0.3 },
  count: { jump: 0.016, boxYds: 5, perAwareness: 0.016, again: 0.4, max: 2, jumpMs: 700, overYds: 0.4, backMs: 300, offBalanceMs: 500, looseMs: 200, satShedFactor: 1.15 },
  tell: { blitz: 0.7, bluff: 0.12, perAwareness: 0.4 },
};
