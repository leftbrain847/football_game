/** Reading the play (lane RD of docs/away/queue.md). Clearer cues for who is open and where to go. Off by default: with `enabled` false nothing here is read. */
export interface NextRdConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_RD: NextRdConfig = { enabled: false };
