/** Zone coverage (lane CV of docs/away/queue.md). Zones that pass receivers off and break on the ball. Off by default: with `enabled` false nothing here is read. */
export interface NextCvConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_CV: NextCvConfig = { enabled: false };
