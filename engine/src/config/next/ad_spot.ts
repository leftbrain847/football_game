import type { CoverageType } from '../defense';
import type { AdMove } from './ad_learn';

export const AD_SPOTS = ['goal', 'prevent', 'killClock', 'sticks'] as const;
export type AdSpotId = (typeof AD_SPOTS)[number];

/** What the defense does in a spot any coach would know (lane AD, `sim/next/ad_spot.ts`). */
export interface AdSpotRule {
  /** How often it plays the spot rather than its own call. */
  chance: number;
  /** The calls it draws from, by weight, and how often one more man comes. */
  calls: Partial<Record<CoverageType, number>>;
  blitz: number;
  /** How it plays them. */
  moves: readonly AdMove[];
}

export interface AdSpotConfig {
  enabled: boolean;
  /** The goal line: this many yards or fewer from the goal. */
  goalYds: number;
  /** You are behind by a score or two (`scores` points at most) with this little time left in the game, and still this far out: it gives you the short ones and the clock. */
  prevent: { seconds: number; scores: number; minYardsToGoal: number };
  /** You are ahead by a score or two with this little time left: it expects a run. */
  killClock: { seconds: number; scores: number };
  /** Third or fourth down with at least this far to go: the zones drop to the sticks, within these depths. */
  sticks: { fromDown: number; minDistance: number; shortYds: number; minDepthYds: number; maxDepthYds: number };
  rules: Record<AdSpotId, AdSpotRule>;
  salt: number;
}

export const DEFAULT_AD_SPOT: AdSpotConfig = {
  enabled: true,
  goalYds: 3,
  prevent: { seconds: 120, scores: 16, minYardsToGoal: 25 },
  killClock: { seconds: 240, scores: 16 },
  sticks: { fromDown: 3, minDistance: 7, shortYds: 1, minDepthYds: 6, maxDepthYds: 10 },
  rules: {
    goal: { chance: 0.7, calls: { runBlitz: 4, cover1: 3, man: 3 }, blitz: 0.4, moves: [] },
    prevent: {
      chance: 0.85, calls: { quarters: 4, cover3: 3, tampa: 3 }, blitz: 0,
      moves: [{ at: 'defense.zone.deepCushionYds', add: 3 }, { at: 'defense.ballBreak.deepReactMs', times: 0.6 }, { at: 'formation.defenseAlignment.lbDepthYds', add: 2 }, { at: 'run.secondaryReadMs', times: 1.5 }],
    },
    killClock: {
      chance: 0.6, calls: { runBlitz: 2, cover1: 3, cover3: 4 }, blitz: 0.2,
      moves: [{ at: 'run.secondaryReadMs', times: 0.75 }, { at: 'formation.defenseAlignment.safetyDepthYds', add: -2 }, { at: 'defense.zone.underneathDepthYds', add: -1.5 }, { at: 'plays.biteMs', times: 1.7 }],
    },
    sticks: { chance: 0.6, calls: { cover3: 3, quarters: 2, sink: 3, poach: 2, tampa: 2 }, blitz: 0.15, moves: [{ at: 'defense.ballBreak.deepReactMs', times: 0.7 }] },
  },
  salt: 0x53504f54,
};
