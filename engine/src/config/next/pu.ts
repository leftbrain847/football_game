/** Pursuit (lane PU of docs/away/queue.md). Better angles and team tackling in the open field. Off by default: with `enabled` false nothing here is read. */
export interface NextPuConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_PU: NextPuConfig = { enabled: false };
