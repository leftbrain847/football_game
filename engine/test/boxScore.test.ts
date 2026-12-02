import { describe, expect, it } from 'vitest';
import { rates, ratingsByRole, simGame, type GameRates } from '../tune/stats';

/**
 * AI v AI on default (neutral) ratings: the box score stays in its bands on a
 * fixed seed set. Bands are wide enough for seed noise but catch a regression
 * to the old engine (every completion a touchdown, no sacks, 66 yards an
 * attempt). `npm run tune` reports the same rates over more plays.
 *
 * Pro-football targets, for reference: completion 60–68%, 6–8 yards an
 * attempt, 10–12 a completion, sacks 5–8% of dropbacks, interceptions 2–3%,
 * 4–4.6 yards a carry. Today's tuning is outside some of them; see
 * `engine/README.md` (Tuning).
 */
const BANDS: Record<keyof GameRates, [number, number]> = {
  cmpPct: [50, 70],
  ypa: [7, 13],
  ypc: [13, 21],
  sackPct: [0.3, 8],
  intPct: [1, 7],
  ypCarry: [2.5, 4.6],
  runLossPct: [3, 18],
  runShortPct: [20, 50],
  runTenPlusPct: [0, 6],
  runTwentyPlusPct: [0, 3],
  passTwentyPlusPct: [20, 45],
  tdPerDrive: [0.25, 0.7],
  playsPerDrive: [4, 8],
  passTdPct: [4, 15],
};

describe('box score (AI v AI, neutral ratings)', () => {
  it('stays in its bands on a fixed seed set', { timeout: 60_000 }, () => {
    const r = rates(simGame({ plays: 1000, seedBase: 0 }));
    for (const [k, [lo, hi]] of Object.entries(BANDS) as [keyof GameRates, [number, number]][]) {
      expect(r[k], k).toBeGreaterThanOrEqual(lo);
      expect(r[k], k).toBeLessThanOrEqual(hi);
    }
  });

  it('ratings still matter: fast receivers against slow corners gain more a throw than the reverse', { timeout: 60_000 }, () => {
    const fast = rates(simGame({ plays: 400, ratings: ratingsByRole({ WR: { speed: 90 }, CB: { speed: 40 } }) }));
    const slow = rates(simGame({ plays: 400, ratings: ratingsByRole({ WR: { speed: 40 }, CB: { speed: 90 } }) }));
    expect(fast.ypa).toBeGreaterThan(slow.ypa + 1);
  });

  it('ratings still matter: a strong line against a weak front runs better and gives up fewer sacks', { timeout: 60_000 }, () => {
    const strong = rates(simGame({ plays: 400, ratings: ratingsByRole({ OL: { passBlock: 90, runBlock: 90, strength: 90 }, DL: { passRush: 30, blockShedding: 30, strength: 30 } }) }));
    const weak = rates(simGame({ plays: 400, ratings: ratingsByRole({ OL: { passBlock: 30, runBlock: 30, strength: 30 }, DL: { passRush: 90, blockShedding: 90, strength: 90 } }) }));
    expect(strong.ypCarry).toBeGreaterThan(weak.ypCarry + 0.5);
    expect(strong.sackPct).toBeLessThanOrEqual(weak.sackPct);
  });
});
