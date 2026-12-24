/** New plays (lane PB of docs/away/queue.md). RPOs, screens, jet sweeps and read option. Off by default: with `enabled` false nothing here is read. */
export interface NextPbConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_PB: NextPbConfig = { enabled: false };
