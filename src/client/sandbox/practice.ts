/**
 * What a choice of practice snaps costs in certainty, in words. Pure. Two different doubts: how far a share counted on
 * so many snaps can sit from the truth (worked out), and how often the teams' practice finds what a rule rewards
 * (measured: docs/decisions/house_rules_chain.md).
 */
import { PRACTICE_SNAPS } from '../../league/sandbox';

/**
 * Practices in which the trait a rule plainly rewards at running back was found, by practice snaps: a rule paying 3
 * points for a juke (elusiveness), a truck (strength) or a hurdle (jumping) that caused a broken tackle, each practiced
 * for the first time in `leagues` made-up 8-team leagues.
 */
export const PRACTICE_FOUND: { leagues: number; of: number; found: Readonly<Record<number, number>> } = { leagues: 12, of: 36, found: { 100: 0, 300: 5, 500: 18, 1000: 28 } };

/** How far off a share counted on `n` snaps can be, 19 times in 20 (percentage points), for something that happens on `share` of snaps. */
export const offBy = (n: number, share = 0.1): number => 196 * Math.sqrt((share * (1 - share)) / n);

/** The first line is what fewer snaps cost the teams; the rest are smaller print. */
export function certaintyWords(n: number, league: boolean): string[] {
  const off = Math.max(1, Math.round(offBy(n))), ten = Math.round((10 * (PRACTICE_FOUND.found[n] ?? 0)) / PRACTICE_FOUND.of);
  const who = league ? 'Teams' : 'In a league, teams';
  return [
    ten === 0 ? `${who} almost never spot who a new rule suits in its first season.` : `${who} spot who a new rule suits about ${ten} time${ten === 1 ? '' : 's'} in 10 in its first season.`,
    ...(n === PRACTICE_SNAPS.standard ? [] : [`${PRACTICE_SNAPS.standard.toLocaleString('en-US')} snaps find it about ${Math.round((10 * PRACTICE_FOUND.found[PRACTICE_SNAPS.standard]!) / PRACTICE_FOUND.of)} times in 10, and take longer to practice. What teams miss they can still find later: each season adds to the last.`]),
    `On this screen, a rule that really fires on 10% of plays can show anywhere from ${Math.max(0, 10 - off)}% to ${10 + off}% over ${n.toLocaleString('en-US')} snaps.`,
  ];
}
