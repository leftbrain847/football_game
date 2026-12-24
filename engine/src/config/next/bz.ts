/** Every body size (lane BZ of docs/away/queue.md). Very small and very big players that move and hit like it. Off by default: with `enabled` false nothing here is read. */
export interface NextBzConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_BZ: NextBzConfig = { enabled: false };
