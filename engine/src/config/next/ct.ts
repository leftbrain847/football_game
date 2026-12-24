/** Catching (lane CT of docs/away/queue.md). Aggressive, safe and run-after catches, toe taps. Off by default: with `enabled` false nothing here is read. */

/** How he goes for the ball: up for it at its highest, two hands and tuck it, or on the move. */
export const CATCH_CALLS = ['high', 'secure', 'run'] as const;
export type CatchCall = (typeof CATCH_CALLS)[number];

export interface CatchCallSpec {
  /** Added to his contest score with a defender in the play… */
  contested: number;
  /** …and with nobody near. */
  open: number;
  /** Added to the ball's own score (`resolution.groundScore`): below 0 = fewer drops. */
  ground: number;
  /** Contest score per inch he is taller than the nearest defender in the play (shorter costs him), up to `maxInches` either way. */
  perInch: number;
  /** His reach is multiplied by this. */
  reachScale: number;
  /** After the catch: the share of his speed he keeps, and holds as his top speed for `gatherMs`. 1 and 0 = he never breaks stride. */
  speedShare: number;
  gatherMs: number;
}

export interface NextCtConfig {
  enabled: boolean;
  calls: Record<CatchCall, CatchCallSpec>;
  maxInches: number;
  /** A call this close to the ball's arrival comes too late: the one before it (or the automatic one) stands, ms. */
  lateMs: number;
  /** The automatic pick, for engine-run receivers and a person who says nothing. */
  auto: {
    /** A defender this close to where the ball comes down puts him in the play, yards. */
    contestYds: number;
    /** In the play, a ball coming down at least this far past the line (or in the end zone) is one to go up for; a shorter one he secures. */
    highFromYds: number;
    /** Nobody in the play, but a defender this close: he secures it before the hit. Nobody that near: he catches and runs. */
    hitYds: number;
  };
}

export const DEFAULT_NEXT_CT: NextCtConfig = {
  enabled: false,
  calls: {
    high: { contested: 0.16, open: -0.04, ground: 0.02, perInch: 0.015, reachScale: 1.12, speedShare: 0.2, gatherMs: 550 },
    secure: { contested: 0.02, open: 0, ground: -0.15, perInch: 0, reachScale: 1, speedShare: 0.6, gatherMs: 300 },
    run: { contested: -0.14, open: 0, ground: 0, perInch: 0, reachScale: 1, speedShare: 1, gatherMs: 0 },
  },
  maxInches: 8,
  lateMs: 100,
  auto: { contestYds: 2.5, highFromYds: 12, hitYds: 3.5 },
};
