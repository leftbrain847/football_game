import { DEFAULT_MN_PRESS, type MnPressConfig } from './mn_press';

/** Man and routes (lane MN of docs/away/queue.md). Press, trail and sharper breaks. Off by default: with `enabled` false nothing here is read. */
export interface NextMnConfig {
  enabled: boolean;
  /** Press at the line, leverage and trail (item 15). */
  press: MnPressConfig;
}

export const DEFAULT_NEXT_MN: NextMnConfig = { enabled: false, press: DEFAULT_MN_PRESS };
