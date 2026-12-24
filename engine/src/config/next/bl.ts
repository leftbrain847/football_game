/** Live ball (lane BL of docs/away/queue.md). Loose balls, tips and bounces that anyone can win. Off by default: with `enabled` false nothing here is read. */
export interface NextBlConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_BL: NextBlConfig = { enabled: false };
