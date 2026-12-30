/**
 * The kneel and the spike (`sim/clockPlay.ts`): two snaps nobody contests, played for the clock. `call` is null on every
 * ordinary snap and then nothing here is read; `clockPlaySnap` gives the layer that sets it for one snap.
 */
export const CLOCK_PLAYS = ['kneel', 'spike'] as const;
export type ClockPlayKind = (typeof CLOCK_PLAYS)[number];

export interface ClockPlaysConfig {
  /** This snap's clock play, or null: an ordinary snap. */
  call: ClockPlayKind | null;
  /** The passer's depth under center, in yards behind the line: a kneel is spotted there, so it is the yard a kneel loses. */
  depthYds: number;
  /** From the snap to the whistle on the field, in ms: his knee down, the ball in the ground. */
  whistleMs: Record<ClockPlayKind, number>;
  /**
   * Game seconds it takes, snap to whistle, in place of `clock.minPlaySeconds` (that is a real run's length). Judged, not
   * measured: nothing in this repo or its data times one.
   */
  seconds: Record<ClockPlayKind, number>;
}

export const DEFAULT_CLOCK_PLAYS: ClockPlaysConfig = {
  call: null,
  depthYds: 1,
  whistleMs: { kneel: 1000, spike: 700 },
  seconds: { kneel: 2, spike: 1 },
};
