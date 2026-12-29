/**
 * What a first season's practice finds at each number of practice snaps: `PRACTICE_FOUND` in
 * src/league/sandbox/practice.ts, which the house rules page shows. `LONG=1` only (about half an hour). A rule paying 3
 * points for a hurdle, a juke or a truck that caused a broken tackle, each practiced in `LEAGUES` made-up 8-team leagues
 * (seeds 1 up, default 6) through the shipped `practiceConfig`. Counted: practices in which a trait that move plainly
 * rewards was found, as a plus, in a running back. The lines are the report; nothing is asserted beyond practice having run.
 */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON } from '../../engine/src';
import { coachingOf, newWorld, ruledOf, setRules } from '../../src/league';
import { PRACTICE, practiceConfig } from '../../src/league/sandbox/practice';
import { practiceTraits } from '../../src/league/trait_practice';
import type { AttributeKey } from '../../src/league/usage/attributes';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { SMALL, smallFranchise } from './fixtures';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL;
const MOVES: { name: string; n: number; rewards: AttributeKey[] }[] = [
  { name: 'hurdle', n: 3, rewards: ['jumping'] }, { name: 'juke', n: 0, rewards: ['elusiveness', 'agility'] }, { name: 'truck', n: 4, rewards: ['strength', 'weightLb'] },
];

describe.runIf(!!process.env.LONG)('what practice finds at each size', () => {
  for (const size of PRACTICE.sizes) it(`${size} snaps`, { timeout: 7_200_000 }, () => {
    const got: Record<string, number> = {}, at = Date.now();
    let of = 0;
    for (const m of MOVES) for (let seed = 1; seed <= Number(process.env.LEAGUES ?? 6); seed++) {
      const w = setRules(newWorld(smallFranchise(seed), { adaptive: true }), { customRules: { list: [{ when: [{ id: 'moveBeat', n: m.n }], then: { id: 'offensePoints', n: 3 } }] } }), ruled = ruledOf(w, CFG);
      const t = practiceTraits({ franchise: w.franchise, ruled, rules: w.rules, coaching: coachingOf(w, ruled.game) }, w.franchise.clock.year, practiceConfig(size, DEFAULT_USAGE_CONFIG.traits))!, rb = t.by.RB ?? {};
      of++;
      if (m.rewards.some((k) => (rb[k]?.w ?? 0) > 0)) got[m.name] = (got[m.name] ?? 0) + 1;
      expect(t.snaps).toBeGreaterThan(0);
      console.log(JSON.stringify({ size, move: m.name, league: seed, snaps: t.snaps, rb: Object.keys(rb) }));
    }
    console.log(JSON.stringify({ size, got, all: Object.values(got).reduce((a, n) => a + n, 0), of, secondsEach: Math.round((Date.now() - at) / 100 / of) / 10 }));
  });
});
