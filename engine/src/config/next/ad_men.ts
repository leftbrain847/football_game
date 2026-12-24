import type { Shell } from '../defense';

/** Taking away your favourite receiver (lane AD, `sim/next/ad_men.ts`). */
export interface AdMenConfig {
  enabled: boolean;
  /** Your last dropbacks it goes by, and how many it takes for one to count half. */
  window: number;
  halfLifeSnaps: number;
  /** The shells it can do it from: zone calls (in a man call somebody already has him). */
  shells: Shell[];
  /** Throws to him before it reacts, and pseudo-throws spread evenly over the five spots. */
  minThrows: number;
  priorThrows: number;
  /** His share of your throws where it starts, and where it does it as often as it ever will (`maxChance` of the time). */
  from: number;
  full: number;
  maxChance: number;
  salt: number;
}

export const DEFAULT_AD_MEN: AdMenConfig = {
  enabled: true,
  window: 16,
  halfLifeSnaps: 8,
  shells: ['zone', 'cover3', 'quarters'],
  minThrows: 3,
  priorThrows: 4,
  from: 0.35,
  full: 0.6,
  maxChance: 0.65,
  salt: 0x4d454e31,
};
