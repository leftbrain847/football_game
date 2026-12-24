import { DEFAULT_NEXT_MN_BREAKS, type NextMnBreaksConfig } from './mn_breaks';

/** Man and routes (lane MN of docs/away/queue.md). Press, trail and sharper breaks. Off by default: with `enabled` false nothing here is read. */
export interface NextMnConfig {
  enabled: boolean;
  /** Sharper breaks and stems that sell. */
  breaks: NextMnBreaksConfig;
}

export const DEFAULT_NEXT_MN: NextMnConfig = { enabled: false, breaks: DEFAULT_NEXT_MN_BREAKS };
