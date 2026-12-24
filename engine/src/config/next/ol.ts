/** Pocket and rush (lane OL of docs/away/queue.md). A pocket with a shape, stunts and rush moves. Off by default: with `enabled` false nothing here is read. */
export interface NextOlConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_OL: NextOlConfig = { enabled: false };
