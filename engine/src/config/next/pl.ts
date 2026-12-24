/** Playtest fixes (lane PL of docs/away/queue.md). What playing it showed was hard to see or do. Off by default: with `enabled` false nothing here is read. */
export interface NextPlConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_PL: NextPlConfig = { enabled: false };
