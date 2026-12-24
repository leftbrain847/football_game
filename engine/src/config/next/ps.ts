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
    /** A back or tight end kept in with nobody to block lets himself out on a route this long after the snap, ms, ... */
    releaseMs: number;
    /** ... this one from the route library. */
    releaseRouteId: string;
  };
  /** Your defensive line slides this far across the ball, yards. */
  shiftYds: number;
  /** Corners: how far off the ball they line up when told to press or to back off, yards (scaled near the goal). */
  corners: { pressYds: number; offYds: number };
  /** Showing blitz: this many linebackers walk up to `depthYds` off the ball, `gapYds` either side of it; who really comes is the call's. */
  show: {
    count: number;
    depthYds: number;
    gapYds: number;
    /** An engine-run offense that sees it keeps its back in to block this often on a pass, ... */
    keepBack: number;
    /** ... less so with an aware passer: this much per point of awareness edge (-1 to 1). */
    perAwareness: number;
  };
  /**
   * The tell: against a person's offense, a linebacker who will blitz walks up (`show.depthYds`) before the snap this
   * often (less often the more aware he is), and one who won't walks up `bluff` of the time. Something to read.
   */
  tell: { blitz: number; bluff: number; perAwareness: number };
}

export const DEFAULT_NEXT_PS: NextPsConfig = {
  enabled: false,
  protect: { slideYds: 1.6, lateMs: 300, mikeShedFactor: 0.6, releaseMs: 1200, releaseRouteId: 'flat' },
  shiftYds: 1.6,
  corners: { pressYds: 1.8, offYds: 9 },
  show: { count: 2, depthYds: 1.8, gapYds: 1.6, keepBack: 0.6, perAwareness: 0.3 },
  tell: { blitz: 0.7, bluff: 0.12, perAwareness: 0.4 },
};
