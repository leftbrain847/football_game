import type { Shell } from '../defense';

/** Taking away your men (lane AD, `sim/next/ad_men.ts`): a double on the receiver you keep throwing to, a spy on a passer who keeps running. */
export interface AdMenConfig {
  enabled: boolean;
  /** Your last dropbacks it goes by, and how many it takes for one to count half. */
  window: number;
  halfLifeSnaps: number;
  double: {
    /** The shells it can double from (a man call has nobody spare). */
    shells: Shell[];
    /** Throws to him before it reacts, and pseudo-throws spread evenly over the five spots. */
    minThrows: number;
    priorThrows: number;
    /** His share of your throws where it starts, and where it does it as often as it ever will (`maxChance` of the time). */
    from: number;
    full: number;
    maxChance: number;
    /** The safety on his side plays over him: this deep, this far inside him. */
    over: { depthYds: number; insideYds: number };
    /** A spare linebacker on his side (zone calls) sinks under him: this deep, this far inside him. */
    under: { depthYds: number; insideYds: number };
  };
  spy: {
    shells: Shell[];
    /** Runs by the passer before it reacts, the share of dropbacks where it starts and where it is full, and the most often it spies. */
    minRuns: number;
    from: number;
    full: number;
    maxChance: number;
  };
  salt: number;
}

export const DEFAULT_AD_MEN: AdMenConfig = {
  enabled: true,
  window: 16,
  halfLifeSnaps: 8,
  double: {
    shells: ['zone', 'hybrid', 'cover3', 'cover1'],
    minThrows: 3,
    priorThrows: 4,
    from: 0.35,
    full: 0.6,
    maxChance: 0.65,
    over: { depthYds: 13, insideYds: 2 },
    under: { depthYds: 6, insideYds: 2 },
  },
  spy: { shells: ['zone', 'cover3', 'quarters'], minRuns: 2, from: 0.12, full: 0.35, maxChance: 0.7 },
  salt: 0x4d454e31,
};
