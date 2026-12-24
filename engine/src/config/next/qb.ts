/** Passing (lane QB of docs/away/queue.md). Touch, lob and bullet balls, body position and pressure. Off by default: with `enabled` false nothing here is read. */
export interface NextQbConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_QB: NextQbConfig = { enabled: false };
