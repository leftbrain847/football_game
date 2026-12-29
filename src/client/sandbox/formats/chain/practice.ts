/**
 * What a choice of practice snaps costs in certainty, in words. Pure. Two different doubts: how far a share counted on
 * so many snaps can sit from the truth (worked out), and how often the teams' practice finds what a rule rewards
 * (in words, `PRACTICE_SPOTS`).
 */
import { PRACTICE, PRACTICE_SPOTS } from '../../../../league/sandbox/practice';

/** How far off a share counted on `n` snaps can be, 19 times in 20 (percentage points), for something that happens on `share` of snaps. */
export const offBy = (n: number, share = 0.1): number => 196 * Math.sqrt((share * (1 - share)) / n);

/** The first line is what matters most; the rest are smaller print. `league`: teams practice there; elsewhere a size is only for the Play button. */
export function certaintyWords(n: number, league: boolean): string[] {
  const off = Math.max(1, Math.round(offBy(n))), std = PRACTICE.standard;
  const share = `On this screen, a rule that really fires on 10% of plays can show anywhere from ${Math.max(0, 10 - off)}% to ${10 + off}% over ${n.toLocaleString('en-US')} snaps.`;
  if (!league) return [share];
  return [
    `In our small tests, ${n.toLocaleString('en-US')} snaps showed teams who a new rule suits ${PRACTICE_SPOTS[n]} in its first season.`,
    ...(n === std ? [] : [`${std.toLocaleString('en-US')} snaps found it ${PRACTICE_SPOTS[std]}, and take longer to practice. What teams miss they can still find later: each season adds to the last.`]),
    share,
  ];
}
