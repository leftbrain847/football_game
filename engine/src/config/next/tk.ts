/** Tackling (lane TK of docs/away/queue.md). Gang tackles, wraps, drags and big hits. Off by default: with `enabled` false nothing here is read. */
export interface NextTkConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_TK: NextTkConfig = { enabled: false };
