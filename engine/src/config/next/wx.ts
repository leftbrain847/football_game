/** Conditions (lane WX of docs/away/queue.md). Weather, stamina and penalties. Off by default: with `enabled` false nothing here is read. */
export interface NextWxConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_WX: NextWxConfig = { enabled: false };
