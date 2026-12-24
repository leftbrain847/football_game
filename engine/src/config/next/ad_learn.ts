import type { CoverageType } from '../defense';

/** The kinds of play the defense tells apart: a run, a pass by how deep the ball goes, and a pass off a run fake. */
export const AD_KINDS = ['run', 'short', 'medium', 'deep', 'fake'] as const;
export type AdKind = (typeof AD_KINDS)[number];

/** EPA a snap each kind of play (in `AD_KINDS` order) makes against a call. */
export type AdHeld = readonly [run: number, short: number, medium: number, deep: number, fake: number];

/** One number of the engine's config (`at`, its dotted path) moved: multiplied by `times`, then `add` added. */
export interface AdMove { at: string; times?: number; add?: number }

/** What the defense learns from your calls in this game (`sim/next/ad_learn.ts`). */
export interface AdLearnConfig {
  /** Snaps of film kept, and how many it takes for one to count half (recent calls weigh more). */
  window: number;
  halfLifeSnaps: number;
  /** A snap at another distance (short, medium, long) counts this much toward this one. */
  otherBand: number;
  /** Pseudo-snaps of what anyone would call here: thin film stays close to it. */
  priorSnaps: number;
  /** A kind called this much more than usual (a share of snaps) is a full lean. */
  fullLean: number;
  /** The most often a sure defense swaps its coordinator's call for one that holds yours. Never all the time: it stays beatable and unreadable. */
  maxSwap: number;
  /** A swap's draw: weight = the coordinator's odds × e^(`perEpa` × EPA saved); no call falls under `menuFloor` of the menu. */
  perEpa: number;
  menuFloor: number;
  /** Calls made to stop the run: a defense keying on a pass never leans further into them, whatever `holds` says. */
  runCalls: readonly CoverageType[];
  /** For a play the standard book doesn't rate (a design): air yards past the line, under `shortAirYds` is a short throw, from `deepAirYds` a deep one. */
  shortAirYds: number;
  deepAirYds: number;
  /** The ball went to a side when it got this far across from the snap, in yards. */
  sideYds: { run: number; pass: number };
  sidePriorSnaps: number;
  /** The side lean (0–1) that starts a shade, and the one that is a full shade. */
  sideFrom: number;
  sideFull: number;
  /** A concept called `times` in your last `window` snaps is a pet play: its kind is keyed on by `extra` more. */
  pet: { window: number; times: number; extra: number };
  /**
   * How it plays what it keys on at a full lean (a part lean goes part of the way): numbers of the snap's own config,
   * moved. Every key has its price, measured in docs/decisions/next_ad.md.
   */
  keys: Record<AdKind, readonly AdMove[]>;
  /** In a two-deep call a safety brought down stays this far past the line where he stops counting as deep, in yards. */
  deepRoomYds: number;
  /** On a side: the whole defense lines up this far over (the engine holds it to `defense.shade.maxYds`); the other side is light. */
  shadeYds: number;
  /** What each call allows, without and with a blitzer. Measured: see docs/decisions/next_ad.md. */
  holds: Record<CoverageType, readonly [AdHeld, AdHeld]>;
  salt: number;
}

export const DEFAULT_AD_LEARN: AdLearnConfig = {
  window: 40,
  halfLifeSnaps: 14,
  otherBand: 0.4,
  priorSnaps: 8,
  fullLean: 0.35,
  maxSwap: 0.65,
  perEpa: 6,
  menuFloor: 0.02,
  runCalls: ['runBlitz'],
  shortAirYds: 7,
  deepAirYds: 16,
  sideYds: { run: 1.5, pass: 3 },
  sidePriorSnaps: 4,
  sideFrom: 0.25,
  sideFull: 0.7,
  pet: { window: 10, times: 4, extra: 0.35 },
  keys: {
    // Everybody creeps up, sits shallow and fills at once: less for the run, more room behind them.
    run: [
      { at: 'formation.defenseAlignment.safetyDepthYds', add: -2 },
      { at: 'formation.defenseAlignment.lbDepthYds', add: -0.6 },
      { at: 'run.secondaryReadMs', times: 0.45 },
      { at: 'run.lbReadMs', times: 0.6 },
      { at: 'plays.biteMs', times: 1.7 },
      { at: 'defense.zone.underneathDepthYds', add: -1.5 },
    ],
    // Everyone drives on the ball as it leaves, so the quick throw is caught and hit; the box is light and late to a run.
    short: [
      { at: 'defense.ballBreak.underneathReactMs', times: 0.3 },
      { at: 'defense.ballBreak.deepReactMs', times: 0.4 },
      { at: 'formation.defenseAlignment.lbDepthYds', add: 1.5 },
      { at: 'run.lbReadMs', times: 1.8 },
      { at: 'run.secondaryReadMs', times: 1.7 },
    ],
    // Everyone reads the passer and drives on the throw a beat sooner; the box is light and late to a run.
    medium: [
      { at: 'defense.ballBreak.underneathReactMs', times: 0.4 },
      { at: 'defense.ballBreak.deepReactMs', times: 0.6 },
      { at: 'defense.match.leadS', add: 0.3 },
      { at: 'formation.defenseAlignment.cbDepthYds', add: 1.5 },
      { at: 'formation.defenseAlignment.lbDepthYds', add: 1.5 },
      { at: 'run.lbReadMs', times: 1.8 },
      { at: 'run.secondaryReadMs', times: 1.7 },
    ],
    // The deep men stay on top and see the ball leave; the box is light and late to a run.
    deep: [
      { at: 'defense.ballBreak.deepReactMs', times: 0.4 },
      { at: 'defense.zone.deepCushionYds', add: 2 },
      { at: 'formation.defenseAlignment.lbDepthYds', add: 1.5 },
      { at: 'run.lbReadMs', times: 1.8 },
      { at: 'run.secondaryReadMs', times: 1.7 },
    ],
    // Nobody steps up for the fake: backers and corners play soft, so a real run and the quick game get a head start.
    fake: [
      { at: 'plays.biteMs', times: 0.3 },
      { at: 'defense.ballBreak.deepReactMs', times: 0.6 },
      { at: 'formation.defenseAlignment.cbDepthYds', add: 1 },
      { at: 'formation.defenseAlignment.lbDepthYds', add: 2.5 },
      { at: 'run.lbReadMs', times: 1.8 },
      { at: 'run.secondaryReadMs', times: 2.2 },
    ],
  },
  deepRoomYds: 0.3,
  shadeYds: 2,
  // Every base play against every call, 150 snaps each, four verticals and the boot 500 (`SNAPS=150 npm run tune -- test/realism/matrix`, 2026-12-23): the
  // engine's own QB throwing, neutral league lineups, no difficulty. Averaged over the plays of a kind.
  holds: {
    zone: [[0.26, 0.12, 0.17, 0.01, -0.04], [0.08, 0.38, 0.64, 0.24, 0.04]],
    cover3: [[0.15, 0.08, 0.08, -0.25, -0.03], [0.05, 0.3, 0.28, -0.46, -0.21]],
    man: [[-0.07, 0.09, 0.37, -0.02, 0.59], [-0.28, 0.32, 0.47, 0.08, 0.09]],
    hybrid: [[-0.05, 0.15, 0.37, 0.03, 0.53], [0.07, 0.42, 0.54, 0.74, 0.27]],
    cover1: [[-0.14, 0.03, 0.07, 0.0, 0.63], [-0.05, 0.32, 0.47, 0.26, 0.37]],
    quarters: [[0.18, 0.18, 0.05, -0.31, 0.63], [0.21, 0.56, 0.49, -0.48, -0.14]],
    sink: [[0.14, 0.24, 0.0, -0.15, 0.15], [-0.02, 0.35, 0.44, -0.04, -0.05]],
    trap: [[0.26, 0.22, 0.22, 0.18, 0.65], [0.08, 0.47, 0.64, 0.43, 0.26]],
    runBlitz: [[-0.3, 0.02, 0.12, -0.3, 0.57], [-0.27, 0.3, 0.4, -0.54, -0.08]],
    tampa: [[-0.05, 0.17, 0.14, -0.36, 0.2], [-0.09, 0.6, 0.63, -0.24, 0.03]],
    poach: [[0.0, 0.12, -0.23, -0.32, 0.27], [0.1, 0.51, 0.04, -0.5, -0.14]],
  },
  salt: 0x51ed270b,
};
