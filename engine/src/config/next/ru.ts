/** Run blocking (lane RU of docs/away/queue.md). Double teams that climb, second-level blocks, cutbacks. Off by default: with `enabled` false nothing here is read. */
export interface NextRuConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_RU: NextRuConfig = { enabled: false };
