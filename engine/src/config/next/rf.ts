/** Run defense (lane RF of docs/away/queue.md). Gap fits, force and spill, linebackers who shed. Off by default: with `enabled` false nothing here is read. */
export interface NextRfConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_RF: NextRfConfig = { enabled: false };
