import { DEFAULT_AD_LOOK, type AdLookConfig } from './ad_look';
import { DEFAULT_AD_MEN, type AdMenConfig } from './ad_men';
import { DEFAULT_AD_LEARN, type AdLearnConfig } from './ad_learn';

/** Smarter defense (lane AD of docs/away/queue.md). The defense learns what you call and disguises. Off by default: with `enabled` false nothing here is read. */
export interface NextAdConfig {
  enabled: boolean;
  /** What it learns from your calls this game, and how far it leans on it (`sim/next/ad_learn.ts`). */
  learn: AdLearnConfig;
  /** What it shows before the snap that it doesn't play: disguised shells and simulated pressure (`sim/next/ad_look.ts`). */
  look: AdLookConfig;
  /** Doubling the receiver you keep throwing to, spying a passer who keeps running (`sim/next/ad_men.ts`). */
  men: AdMenConfig;
}

export const DEFAULT_NEXT_AD: NextAdConfig = { enabled: false, learn: DEFAULT_AD_LEARN, look: DEFAULT_AD_LOOK, men: DEFAULT_AD_MEN };
