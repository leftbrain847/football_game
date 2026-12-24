/** Kicking (lane KI of docs/away/queue.md). A kick meter, and kicks you can see. Off by default: with `enabled` false nothing here is read. */
export interface NextKiConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_KI: NextKiConfig = { enabled: false };
