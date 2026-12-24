import { DEFAULT_NEXT_MN_RECOVER, type NextMnRecoverConfig } from './mn_recover';
import { DEFAULT_MN_PRESS, type MnPressConfig } from './mn_press';
import { DEFAULT_NEXT_MN_BREAKS, type NextMnBreaksConfig } from './mn_breaks';
import { DEFAULT_NEXT_MN_ADJUST, type NextMnAdjustConfig } from './mn_adjust';
import { DEFAULT_NEXT_MN_RUBS, type NextMnRubsConfig } from './mn_rubs';

/** Man and routes (lane MN of docs/away/queue.md). Press, trail and sharper breaks. Off by default: with `enabled` false nothing here is read. */
export interface NextMnConfig {
  enabled: boolean;
  /** Press at the line, leverage and trail (item 15). */
  press: MnPressConfig;
  /** Sharper breaks and stems that sell. */
  breaks: NextMnBreaksConfig;
  /** Receivers who adjust: the scramble drill, sitting down in a zone, bending away from a man. */
  adjust: NextMnAdjustConfig;
  /** Traffic in man coverage: going round a crossing receiver, or trading men. */
  rubs: NextMnRubsConfig;
  /** Making up ground in man coverage. */
  recover: NextMnRecoverConfig;
}

export const DEFAULT_NEXT_MN: NextMnConfig = { enabled: false, press: DEFAULT_MN_PRESS, breaks: DEFAULT_NEXT_MN_BREAKS, adjust: DEFAULT_NEXT_MN_ADJUST, rubs: DEFAULT_NEXT_MN_RUBS, recover: DEFAULT_NEXT_MN_RECOVER };
