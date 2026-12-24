import { DEFAULT_NEXT_MN_ADJUST, type NextMnAdjustConfig } from './mn_adjust';

/** Man and routes (lane MN of docs/away/queue.md). Press, trail and sharper breaks. Off by default: with `enabled` false nothing here is read. */
export interface NextMnConfig {
  enabled: boolean;
  /** Receivers who adjust: scramble drill, sitting in zone, running away from man (`./mn_adjust`). */
  adjust: NextMnAdjustConfig;
}

export const DEFAULT_NEXT_MN: NextMnConfig = { enabled: false, adjust: DEFAULT_NEXT_MN_ADJUST };
