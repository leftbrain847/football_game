/** Smarter offense (lane AO of docs/away/queue.md). The offense attacks what you give it. Off by default: with `enabled` false nothing here is read. */
export interface NextAoConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_AO: NextAoConfig = { enabled: false };
