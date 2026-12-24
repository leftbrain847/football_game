/** Star players (lane ST of docs/away/queue.md). Great players play differently, not only better. Off by default: with `enabled` false nothing here is read. */
export interface NextStConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_ST: NextStConfig = { enabled: false };
