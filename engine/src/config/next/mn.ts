/** Man and routes (lane MN of docs/away/queue.md). Press, trail and sharper breaks. Off by default: with `enabled` false nothing here is read. */
export interface NextMnConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_MN: NextMnConfig = { enabled: false };
