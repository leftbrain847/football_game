import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON } from '../../engine/src';
import { batchGame, ratesOf, type RealismRates } from './harness';

/**
 * Full AI-v-AI games on the clock with franchise lineups read like a pro box score (per team per game). A small seeded
 * batch keeps it fast, so the bands are the pro averages widened by the noise of a few games; the tuning run
 * (`GAMES=200 npm run tune`, test/realism/realism.tune.ts) measures the same over many. Approximate pro averages
 * (recent seasons): 21–23 points, 62–65 offensive snaps, about 11 drives, 4.2–4.4 yards a carry, 64–66% completions,
 * 6.8–7.2 yards an attempt (about 6 net a dropback), 2.2–2.5 sacks, 0.8 interceptions, 5–7 missed tackles,
 * 38–40% on third down.
 */
const BANDS: Partial<Record<keyof RealismRates, [number, number]>> = {
  points: [12, 31],
  snaps: [57, 72],
  drives: [8.5, 13],
  ypc: [3.6, 5.4],
  cmpPct: [56, 72],
  ypa: [5.8, 8.6],
  netPerDropback: [4.8, 7.6],
  sacks: [1, 4.5],
  interceptions: [0, 1.8],
  brokenTackles: [3, 20],
  thirdDownPct: [30, 55],
};

describe('full games read like pro football (realism batch)', () => {
  it('stays in its bands on a fixed seed set', { timeout: 120_000 }, () => {
    // The engine as games are played, every feature on (J, 2026-12-28).
    const r = ratesOf(Array.from({ length: 6 }, (_, i) => batchGame(1, i, NEXT_ALL_ON)));
    for (const [k, [lo, hi]] of Object.entries(BANDS) as [keyof RealismRates, [number, number]][]) {
      expect(r[k], k).toBeGreaterThanOrEqual(lo);
      expect(r[k], k).toBeLessThanOrEqual(hi);
    }
  });
});
