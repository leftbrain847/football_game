/**
 * How many practice snaps a league gives its house rules: one choice, used by "Try it" and by the teams' own practice
 * before a season (`../trait_practice.ts`). Fewer snaps are a shorter wait and a blurrier answer; `practiceCost` says how
 * much blurrier, worked out from the snaps alone, and `PRACTICE_FOUND` what practice found, measured. The standard is
 * what every league practices today, untouched. Pure.
 */
import type { FranchiseState } from '../../franchise/types';
import type { UsageConfig } from '../usage/config';

export const PRACTICE = {
  /** The sizes offered (J, 2026-12-28). */
  sizes: [100, 300, 500, 1000] as readonly number[],
  standard: 1000,
  /** The example the cost is told by: a rule that fires on this share of snaps. */
  exampleShare: 0.2,
  /** Standard errors either side in the example (19 in 20 land inside). */
  z: 1.96,
};

/** The size chosen; anything that isn't one of the sizes is the standard. */
export const practiceSnapsOf = (s: { practiceSnaps?: number }): number => (PRACTICE.sizes.includes(s.practiceSnaps ?? NaN) ? s.practiceSnaps! : PRACTICE.standard);

export interface PracticeCost {
  /** The example rule's share, read off this many snaps: from … to (19 times in 20). */
  from: number; to: number;
  /** The smallest payoff teams can tell from luck, against what the standard shows (1 at the standard). */
  smallest: number;
  /** The wait, against the standard's. */
  wait: number;
}

/** Luck shrinks with the square root of the snaps. */
export function practiceCost(snaps: number): PracticeCost {
  const p = PRACTICE.exampleShare, m = PRACTICE.z * Math.sqrt((p * (1 - p)) / snaps);
  return { from: p - m, to: p + m, smallest: Math.sqrt(PRACTICE.standard / snaps), wait: snaps / PRACTICE.standard };
}

/**
 * The practice settings for a league that chose `snaps`: every count scaled together (the first season's snaps, a later
 * season's, what a rule must have paid, the most it may take to). What it takes to believe a trait does not move: fewer
 * snaps find less, they never find it on weaker evidence. At the standard, `base` itself.
 */
export function practiceConfig(snaps: number, base: UsageConfig['traits']): UsageConfig['traits'] {
  if (snaps === PRACTICE.standard) return base;
  const k = snaps / PRACTICE.standard, at = (n: number): number => Math.max(1, Math.round(n * k));
  return { ...base, firstSnaps: at(base.firstSnaps), snaps: at(base.snaps), minPaid: at(base.minPaid), maxSnaps: at(base.maxSnaps) };
}

/** What a franchise chose (its saved sandbox). */
export const practiceChosen = (f: FranchiseState): number => practiceSnapsOf((f.extra?.sandbox as { practiceSnaps?: number } | undefined) ?? {});

/**
 * What a first season's practice found at each size, measured through `practiceConfig` (2026-12-29,
 * `LONG=1 test/league/practice_snaps_measure.test.ts`): a rule paying 3 points for a hurdle, a juke or a truck that caused
 * a broken tackle, each in six made-up 8-team leagues; `by` is how many of the `practices` found a trait it plainly
 * rewards in a running back (jumping; elusiveness or agility; strength or weight). One season, small leagues, one kind of
 * rule: later seasons add to it, and a rule that pays less often is found less often.
 */
export const PRACTICE_FOUND: { practices: number; by: Readonly<Record<number, number>> } = { practices: 18, by: { 100: 0, 300: 5, 500: 10, 1000: 14 } };
