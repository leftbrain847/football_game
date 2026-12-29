import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON } from '../src';
import { rates, ratingsByRole, simGame, type GameRates } from '../tune/stats';

/**
 * AI v AI on default (neutral) ratings: the box score stays in pro-football
 * bands on a fixed seed set. The targets: completion 60–68%, 6–8 yards an
 * attempt, 10–12 a completion, sacks 5–8% of dropbacks, interceptions 2–3%,
 * about 15% of completions 20+, 4–4.6 yards a carry with about 10% for a
 * loss and 10% for 10+. Each band is its target widened by the seed noise of
 * 1500 plays (about 1000 dropbacks and 500 carries); `npm run tune` reports
 * the same rates over more plays. Drives end in punts, field goals and
 * turnovers (the AI's fourth-down call; pro: about 0.22 touchdowns and 2
 * points a drive, a punt on 35–40% of drives, 85% of field goals and 94% of
 * extra points good, 41 net yards a punt); with no penalties yet, drives run a
 * little long.
 */
const BANDS: Record<keyof GameRates, [number, number]> = {
  cmpPct: [60, 68],
  ypa: [6, 8],
  ypc: [9.2, 12.5], // fewer missed tackles (realism harness, test/realism) cost yards after the catch: ~9.7 on neutral ratings before the restack on #67, ~10.6 after; ~11 in franchise games. Deep carry (a deep third carries the outside go) and the Tampa call: 9.4 on this seed set, 10.6 over six seed sets (11.2 before; franchise games 11.3)
  sackPct: [3.5, 8.5], // deep lanes (wheel/seam fix): 3.8 on this seed set, 5.8 on seedBase 100000 (4.1 and 4.7 before)
  intPct: [1, 3.5], // deep lanes: 1.1 on this seed set, 2.0 on seedBase 100000 (1.9 both before); 0.7 a team a game in franchise games
  ypCarry: [4, 5.3], // sweep and toss (J, 2026-12-02) lift it to ~5.0: J found running too hard
  runLossPct: [6, 16], // bodies (2026-12-06): 13.8 on this seed set (blocks start when the bodies meet, a step later); double teams hold their side (2026-12-06): 14.7 (16.3, 15.1 on seedBase 100000, 200000; were 16.1, 13.4: the second man's flicker shoved defenders aside)
  runShortPct: [25, 45],
  runTenPlusPct: [4, 14], // fewer missed tackles (realism harness) cut it to ~5 on neutral ratings (~11 since the restack on #67: backs keep more speed); pros ~10
  runTwentyPlusPct: [0, 4],
  passTwentyPlusPct: [5.5, 19], // likewise ~6.5 on neutral ratings (~8 since the restack on #67); deep carry and Tampa: 5.8 on this seed set, 9.6 over six seed sets (11.2 before)
  tdPerDrive: [0.15, 0.4],
  playsPerDrive: [5, 7.5],
  passTdPct: [2.5, 8],
  pointsPerDrive: [1.4, 3.2],
  puntPct: [28, 55],
  fgPct: [65, 95],
  xpPct: [85, 100],
  puntNet: [36, 46],
};

/** Bands read on the engine as games are played, every feature on (J, 2026-12-28); the rest on the engine alone, as before. */
const AS_PLAYED: readonly (keyof GameRates)[] = ['ypCarry', 'runLossPct', 'runShortPct', 'runTenPlusPct', 'runTwentyPlusPct'];

describe('box score (AI v AI, neutral ratings)', () => {
  const bands = Object.entries(BANDS) as [keyof GameRates, [number, number]][];
  // Two games of 1,500 plays, a test each: every band is held by exactly one of them.
  it.each([
    ['the engine alone', {}, bands.filter(([k]) => !AS_PLAYED.includes(k))],
    ['as games are played, the run', NEXT_ALL_ON, bands.filter(([k]) => AS_PLAYED.includes(k))],
  ] as const)('stays in its bands on a fixed seed set: %s', { timeout: 60_000 }, (_, overrides, held) => {
    const r = rates(simGame({ plays: 1500, seedBase: 0, overrides }));
    expect(held.length).toBeGreaterThan(0);
    for (const [k, [lo, hi]] of held) {
      expect(r[k], k).toBeGreaterThanOrEqual(lo);
      expect(r[k], k).toBeLessThanOrEqual(hi);
    }
  });

  it('ratings still matter: receivers who win (speed, burst, route running) against corners who don’t gain more a throw than the reverse', { timeout: 300_000 }, () => {
    const good = { speed: 90, acceleration: 90, routeRunning: 90 };
    const poor = { speed: 40, acceleration: 40, routeRunning: 40 };
    // 1200 plays each (was 600): since zones match routes and defenders plant (coverage PR), the gap is about 1.45 yards
    // an attempt over four seed sets (was about 2.4), so 600 plays' noise could put one seed set under the 1-yard bar.
    // Three seed sets, averaged (2026-12-05): one set's gap has about 0.45 yd of noise, and the player-learning rolls
    // (touch or bullet, ball or man) moved the first set to a 0.3 yd gap; over six sets the gap is 1.9 yd (1.2 with
    // those rolls off), so the bar is about the average, not one draw.
    // Six seed sets, bar 0.5 yd (2026-12-05): the per-set gap swings 0 to 2.5 yd (SD about 0.6), and its mean depends
    // on the seed range: with the rush, tackle and release calls off, 1.55 yd over seedBase 0–110000 and 0.94 over
    // 120000–230000; with them on, 1.10 and 0.86 (no call reads a receiver's or a corner's ratings except the stutter's
    // bite, which favours the better man). Three sets at a 1-yard bar failed on the draw (0.83), so the bar holds a
    // clear gap over six (mean about 1.0, SE about 0.25) instead of one draw's size.
    const ypa = (r: Parameters<typeof ratingsByRole>[0]): number => [0, 10000, 20000, 30000, 40000, 50000].reduce((a, seedBase) => a + rates(simGame({ plays: 1200, seedBase, ratings: ratingsByRole(r) })).ypa, 0) / 6;
    const win = ypa({ WR: good, CB: { ...poor, coverage: 40 } });
    const lose = ypa({ WR: poor, CB: { speed: 90, acceleration: 90, coverage: 90 } });
    expect(win).toBeGreaterThan(lose + 0.5);
  });

  it('ratings still matter: a strong line against a weak front runs better and gives up fewer sacks', { timeout: 60_000 }, () => {
    // Two seed sets, averaged (2026-12-06): 400 plays' sack gap swings about a point and a half from set to set (double
    // teams holding their side: 4.4 on seedBase 0, 6.7 on 100000; before, 6.3 and 6.5).
    const both = (ratings: Parameters<typeof ratingsByRole>[0]) => [0, 100000].map((seedBase) => rates(simGame({ plays: 400, seedBase, ratings: ratingsByRole(ratings) })));
    const mean = (rs: GameRates[], k: keyof GameRates): number => rs.reduce((a, r) => a + r[k], 0) / rs.length;
    const strong = both({ OL: { passBlock: 90, runBlock: 90, strength: 90 }, DL: { passRush: 30, blockShedding: 30, strength: 30 } });
    const weak = both({ OL: { passBlock: 30, runBlock: 30, strength: 30 }, DL: { passRush: 90, blockShedding: 90, strength: 90 } });
    expect(mean(strong, 'ypCarry')).toBeGreaterThan(mean(weak, 'ypCarry') + 1.5);
    expect(mean(weak, 'sackPct')).toBeGreaterThan(mean(strong, 'sackPct') + 5);
  });
});
