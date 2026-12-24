/** Running quarterback (lane MQ of docs/away/queue.md). Designed runs, scrambles and safer slides. Off by default: with `enabled` false nothing here is read. */
export interface NextMqConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_MQ: NextMqConfig = { enabled: false };
