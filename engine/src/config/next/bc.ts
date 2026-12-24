/** Ball carrier (lane BC of docs/away/queue.md). Stumbles, chained moves and change of pace. Off by default: with `enabled` false nothing here is read. */
export interface NextBcConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_BC: NextBcConfig = { enabled: false };
