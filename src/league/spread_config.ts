/**
 * Your play spreads (docs/decisions/your_play_spreads.md): what a play you drew became once other teams ran it. This is
 * the switch and the numbers the story is held to. Read by `insight/spread.ts` (the story), `designs.ts` (who you gave a
 * play to) and the play's page.
 */
export interface SpreadConfig {
  /** Off: no story on a play's page, and the save keeps nothing new. */
  enabled: boolean;
  /** Snaps a defense, a call or a season needs before its points a play are compared with the rest. */
  minSnaps: number;
  /**
   * How far from the rest a defense or a call must stand, in standard errors, before the story calls it an answer. The
   * best of about 30 defenses looks good by luck alone; at 3, luck puts any of them there about once in 25 tries.
   */
  sureSe: number;
  /**
   * A call defenses turned to: the fewest times it was called against the play in its last season, and the chance that
   * luck alone gives such a rise (exact tests, as a season can hold few snaps). About 30 calls are looked at each time.
   */
  minCalls: number;
  luck: number;
}

export const DEFAULT_SPREAD_CONFIG: SpreadConfig = { enabled: false, minSnaps: 20, sureSe: 3, minCalls: 5, luck: 0.001 };
