/**
 * Teams practice a rule change (src/league/trait_practice.ts, docs/decisions/trait_practice.md; J, 2026-12-28). Nobody
 * is told what a rule rewards: practice finds it, and drafts follow.
 */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, type CustomRule } from '../../engine/src';
import { coachingOf, newWorld, ruledOf, setRules, simYears, type LeagueWorld } from '../../src/league';
import { practiceTraits, traitKey } from '../../src/league/trait_practice';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { usageModel } from '../../src/league/usage/model';
import type { TraitState } from '../../src/league/usage/traits';
import { practiceDue, usageModelOf, withSeasonStart } from '../../src/league/world';
import { SMALL, smallFranchise } from './fixtures';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL;
const MOVES = { juke: 0, hurdle: 3, truck: 4 } as const;
/** So many points to the offense when this move causes a broken tackle. */
const pays = (move: keyof typeof MOVES, n: number): CustomRule => ({ when: [{ id: 'moveBeat', n: MOVES[move] }], then: { id: 'offensePoints', n } });
const leagueOf = (seed: number, ...list: CustomRule[]): LeagueWorld => setRules(newWorld(smallFranchise(seed), { adaptive: true }), list.length ? { customRules: { list } } : {});
const practice = (w: LeagueWorld, over: Partial<typeof DEFAULT_USAGE_CONFIG.traits> = {}, before?: TraitState): TraitState | undefined => {
  const ruled = ruledOf(w, CFG);
  return practiceTraits({ franchise: w.franchise, ruled, rules: w.rules, coaching: coachingOf(w, ruled.game), before }, w.franchise.clock.year, { ...DEFAULT_USAGE_CONFIG.traits, ...over });
};

describe('practice after a rule change', () => {
  it('a league with no house rules practices nothing and is the same world', () => {
    const w = leagueOf(11);
    expect(traitKey(w.rules)).toBeNull();
    expect(practiceDue(w)).toBe(false);
    expect(practice(w)).toBeUndefined();
    expect(withSeasonStart(w, CFG).traits).toBeUndefined();
    // A rule switched off is no rule.
    expect(traitKey(leagueOf(11, { ...pays('juke', 3), off: true }).rules)).toBeNull();
  });

  it('is seeded, plays runs and passes, and adds to the season before under the same rules only', { timeout: 300_000 }, () => {
    const small = { firstSnaps: 40, snaps: 20, minPaid: 0 }, w = leagueOf(11, pays('juke', 1)), a = practice(w, small)!, b = practice(w, small)!;
    expect(b).toEqual(a);
    expect(a.snaps).toBe(80);
    expect(a.kinds['run']).toBeGreaterThan(0);
    expect(a.kinds['pass']).toBeGreaterThan(0);
    const fresh = practice(w, { ...small, firstSnaps: 20 })!, next = practice(w, small, a)!, other = practice(leagueOf(11, pays('truck', 1)), { ...small, firstSnaps: 20 }, a)!, alone = practice(leagueOf(11, pays('truck', 1)), { ...small, firstSnaps: 20 })!;
    const seen = (t: TraitState): number => t.sums![0].RB![0]!;
    expect(seen(next)).toBeCloseTo(seen(fresh) + seen(a) * DEFAULT_USAGE_CONFIG.traits.memory, 0);
    expect(other).toEqual(alone);
  });

  it('a rule that almost never pays is given up on early, and says nothing', { timeout: 120_000 }, () => {
    const t = practice(leagueOf(11, { when: [{ id: 'lateralCaught' }], then: { id: 'offensePoints', n: 3 } }))!;
    expect(t.snaps).toBeLessThanOrEqual(2 * DEFAULT_USAGE_CONFIG.traits.lookEvery);
    expect(t.by).toEqual({});
  });

  it.each([['juke', 'elusiveness', 12], ['truck', 'strength', 13], ['hurdle', 'jumping', 11]] as const)('finds what a %s that caused a broken tackle rewards at running back: %s', { timeout: 900_000 }, (move, trait, seed) => {
    const t = practice(leagueOf(seed, pays(move, 1)))!;
    console.log(move, JSON.stringify(t.by), JSON.stringify(t.whole));
    expect(t.by.RB?.[trait]?.w).toBeGreaterThan(0);
  });

  it('a man is worth more for a trait the rules reward, at his team\'s trust, never past the cap; under other rules it is not read', () => {
    const w0 = leagueOf(11, pays('juke', 3)), team = w0.franchise.league.teams[0]!.id, rb = Object.values(w0.franchise.players).find((p) => p.position === 'RB')!;
    const traits: TraitState = { version: 1, key: traitKey(w0.rules)!, year: w0.franchise.clock.year, snaps: 1, kinds: {}, paid: 1, whole: { RB: 10_000 }, by: { RB: { elusiveness: { w: 2000, mean: 60 } } } };
    const man = (elusiveness: number) => ({ ...rb, id: 'x', ratings: { ...rb.ratings, elusiveness } });
    const at = (trust: number, e: number) => usageModel(null, { trust: { [team]: trust }, traits }).attrPoints(team, 'RB', man(e));
    expect(at(1, 60)).toBe(0);
    expect(at(1, 70)).toBeCloseTo(0.002 * 10 * DEFAULT_USAGE_CONFIG.traits.perEpa.RB!, 2);
    expect(at(0.5, 70)).toBeCloseTo(at(1, 70) / 2, 2);
    expect(at(1, 50)).toBeCloseTo(-at(1, 70), 2);
    expect(at(2, 100)).toBe(DEFAULT_USAGE_CONFIG.traits.maxPoints);
    // A position whose better men earn the points weighs more.
    expect(usageModel(null, { traits }).leagueWeights().RB).toBeGreaterThan(usageModel(null).leagueWeights().RB);
    const w = { ...w0, traits };
    expect(usageModelOf(w).attrPoints(null, 'RB', man(70))).toBeGreaterThan(0);
    expect(usageModelOf(setRules(w, { customRules: { list: [pays('truck', 3)] } })).attrPoints(null, 'RB', man(70))).toBe(0);
  });
});

/**
 * J's test (2026-12-28), in place of tall receivers: a house rule on a small league, looked at after 5, 7 and 10 seasons;
 * the men with what it rewards going meaningfully earlier by any of those is a pass. Read against the same league with
 * no rule: every year's class is the same men, so each man's pick is set beside his own.
 */
describe('drafts follow what a rule rewards', () => {
  const DRAFT = { seed: 12, looks: [5, 7, 10], picks: 5 };
  it('the backs who fit it best go earlier than the backs who fit it worst', { timeout: 3_600_000 }, () => {
    const start = [leagueOf(DRAFT.seed, pays('juke', 3)), leagueOf(DRAFT.seed)] as const;
    let worlds: [LeagueWorld, LeagueWorld] = [...start], years = 0, gap = 0;
    const men: { fit: number; earlier: number }[] = [];
    for (const look of DRAFT.looks) {
      for (; years < look; years++) {
        const before = worlds;
        worlds = worlds.map((w) => simYears(w, 1, CFG)) as [LeagueWorld, LeagueWorld];
        const drafts = worlds.map((w, i) => {
          const year = w.franchise.clock.year - 1, all = Object.values(w.franchise.players), last = 1 + Math.max(0, ...all.map((p) => (p.draft?.year === year ? p.draft.pick : 0)));
          return new Map(all.filter((p) => p.position === 'RB' && !before[i]!.franchise.players[p.id]).map((p) => [p.id, { p, pick: p.draft?.year === year && p.draft.round > 0 ? p.draft.pick : last }]));
        });
        for (const [id, x] of drafts[0]!) { const y = drafts[1]!.get(id); if (y) men.push({ fit: x.p.ratings.elusiveness + x.p.ratings.agility, earlier: y.pick - x.pick }); }
      }
      const by = [...men].sort((a, b) => a.fit - b.fit), n = Math.floor(by.length / 3), mean = (xs: typeof men): number => xs.reduce((a, m) => a + m.earlier, 0) / xs.length;
      gap = mean(by.slice(-n)) - mean(by.slice(0, n));
      console.log(`after ${look} seasons: the best third ${mean(by.slice(-n)).toFixed(1)} picks earlier, the worst third ${mean(by.slice(0, n)).toFixed(1)}; ${men.length} backs`);
      if (gap >= DRAFT.picks) break;
    }
    expect(men.length).toBeGreaterThan(20);
    expect(gap).toBeGreaterThanOrEqual(DRAFT.picks);
  });
});
