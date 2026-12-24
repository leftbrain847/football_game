/** Field effects (lane FX of docs/away/queue.md). Turf, dirt, spray and marks from real contact. Off by default: with `enabled` false nothing here is read. */
export interface NextFxConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_FX: NextFxConfig = { enabled: false };
