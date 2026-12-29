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
export const PRACTICE_FOUND: { leagues: number; of: number; found: Readonly<Record<number, number>> } = { leagues: 0, of: 0, found: {} };

/** How far off a share counted on `n` snaps can be, 19 times in 20 (percentage points), for something that happens on `share` of snaps. */
export const offBy = (n: number, share = 0.1): number => 196 * Math.sqrt((share * (1 - share)) / n);

const num = (n: number): string => n.toLocaleString('en-US');

export function certaintyWords(n: number, league: boolean, m: typeof PRACTICE_FOUND = PRACTICE_FOUND): string[] {
  const off = Math.max(1, Math.round(offBy(n))), out: string[] = [];
  if (league && m.of) {
    const ten = Math.round((10 * (m.found[n] ?? 0)) / m.of);
    out.push(ten === 0 ? 'Teams will almost never spot who a new rule suits in its first season.' : `Teams spot who a new rule suits about ${ten} time${ten === 1 ? '' : 's'} in 10 in its first season.`);
    if (n !== PRACTICE_SNAPS.standard) out.push('What they miss, they can still find later: each season’s practice adds to the last.');
  }
  out.push(`When you play ${num(n)} snaps here, a rule that really fires on 10% of plays can show anywhere from ${Math.max(0, 10 - off)}% to ${10 + off}%.`);
  return out;
}
