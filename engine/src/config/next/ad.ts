/** Smarter defense (lane AD of docs/away/queue.md). The defense learns what you call and disguises. Off by default: with `enabled` false nothing here is read. */
export interface NextAdConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_AD: NextAdConfig = { enabled: false };
