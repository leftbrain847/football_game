/** Your defender (lane DU of docs/away/queue.md). Rush moves, hit stick, swat or pick. Off by default: with `enabled` false nothing here is read. */
export interface NextDuConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_DU: NextDuConfig = { enabled: false };
