/** At the line (lane PS of docs/away/queue.md). Hot routes, protections and defensive shifts. Off by default: with `enabled` false nothing here is read. */
export interface NextPsConfig {
  enabled: boolean;
}

export const DEFAULT_NEXT_PS: NextPsConfig = { enabled: false };
