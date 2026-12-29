/**
 * What a choice of practice snaps costs in certainty, in words. Pure. Two different doubts: how far a share counted on
 * so many snaps can sit from the truth (worked out), and how often the teams' practice finds what a rule rewards
 * (measured, `PRACTICE_FOUND`).
 */
import { PRACTICE, PRACTICE_FOUND } from '../../../../league/sandbox/practice';

/** How far off a share counted on `n` snaps can be, 19 times in 20 (percentage points), for something that happens on `share` of snaps. */
export const offBy = (n: number, share = 0.1): number => 196 * Math.sqrt((share * (1 - share)) / n);

/** How often practice of `n` snaps spots who a rule suits, of ten times. */
const inTen = (n: number): number => Math.round((10 * (PRACTICE_FOUND.by[n] ?? 0)) / PRACTICE_FOUND.practices);

/** The first line is what matters most; the rest are smaller print. `league`: teams practice there; elsewhere a size is only for the Play button. */
export function certaintyWords(n: number, league: boolean): string[] {
  const off = Math.max(1, Math.round(offBy(n))), ten = inTen(n), std = PRACTICE.standard;
  const share = `On this screen, a rule that really fires on 10% of plays can show anywhere from ${Math.max(0, 10 - off)}% to ${10 + off}% over ${n.toLocaleString('en-US')} snaps.`;
  if (!league) return [share];
  return [
    ten === 0 ? 'In our tests, teams almost never spotted who a new rule suits in its first season.' : `In our tests, teams spotted who a new rule suits about ${ten} time${ten === 1 ? '' : 's'} in 10 in its first season.`,
    ...(n === std ? [] : [`${std.toLocaleString('en-US')} snaps found it about ${inTen(std)} times in 10, and take longer to practice. What teams miss they can still find later: each season adds to the last.`]),
    share,
  ];
}
