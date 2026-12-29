/**
 * What teams learn from a physics change, league by league and season by season: the numbers in
 * docs/decisions/physics_practice.md. `LONG=1` only (about 5 minutes a league and change). Nothing is asserted beyond
 * practice having run: the lines are the report. `DIALS` (default `{"traction":0.4}`, any of the Physics dials),
 * `SEEDS` (default `1,2,3,4,5,6`), `SEASONS` (default 2; the rosters stay as they are).
 */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON } from '../../engine/src';
import { coachingOf, newWorld, ruledOf, setRules } from '../../src/league';
import { standardPhysics } from '../../src/league/physics_change';
import { physicsLayer, type PhysicsValues } from '../../src/league/sandbox/physics';
import { practiceTraits } from '../../src/league/trait_practice';
import { DEFAULT_USAGE_CONFIG, physicsPractice } from '../../src/league/usage/config';
import type { TraitState } from '../../src/league/usage/traits';
import { SMALL, smallFranchise } from './fixtures';

const env = process.env, CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL;
const DIALS = JSON.parse(env.DIALS ?? '{"traction":0.4}') as PhysicsValues, SEEDS = (env.SEEDS ?? '1,2,3,4,5,6').split(',').map(Number), SEASONS = Number(env.SEASONS ?? 2);

describe.runIf(!!env.LONG)('what teams learn from a physics change', () => {
  for (const seed of SEEDS) it(`league ${seed}`, { timeout: 3_600_000 }, () => {
    const w = setRules(newWorld(smallFranchise(seed), { adaptive: true }), physicsLayer(DIALS)), ruled = ruledOf(w, CFG), plain = ruledOf({ rules: standardPhysics(w.rules) }, CFG).game.engine;
    let before: TraitState | undefined;
    for (let season = 1; season <= SEASONS; season++) {
      before = practiceTraits({ franchise: w.franchise, ruled, rules: w.rules, plain, coaching: coachingOf(w, ruled.game), before }, w.franchise.clock.year + season - 1, physicsPractice(DEFAULT_USAGE_CONFIG.traits), 'physics')!;
      console.log(JSON.stringify({ dials: DIALS, league: seed, season, snaps: before.snaps, altered: before.paid, found: before.by, whole: before.whole }));
      expect(before.snaps).toBeGreaterThan(0);
    }
  });
});
