import { DEFAULT_BALL_PLACEMENT, type BallPlacementConfig } from './qb_placement';

/** Passing (lane QB of docs/away/queue.md). Touch, lob and bullet balls, body position and pressure. Off by default: with `enabled` false nothing here is read. */
export interface NextQbConfig {
  enabled: boolean;
  /** Where on his man the ball goes, and how high (sim/next/qb_placement.ts). */
  placement: BallPlacementConfig;
}

export const DEFAULT_NEXT_QB: NextQbConfig = { enabled: false, placement: DEFAULT_BALL_PLACEMENT };
