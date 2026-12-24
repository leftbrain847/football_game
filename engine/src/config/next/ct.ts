/** Catching (lane CT of docs/away/queue.md). Aggressive, safe and run-after catches, toe taps. Off by default: with `enabled` false nothing here is read. */
export interface NextCtConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_CT: NextCtConfig = { enabled: false };
