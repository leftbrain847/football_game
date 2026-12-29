/**
 * Teams practice a physics change (src/league/physics_change.ts, src/league/trait_practice.ts,
 * docs/decisions/physics_practice.md): the same nudged snap played under the league's physics and under the standard
 * ones. Nobody is told what a dial does: practice finds it, and finds nothing where there is nothing to use.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, NEXT_ALL_ON, deepMerge, resolveConfig, type CustomRule, type DeepPartial, type GameConfig } from '../../engine/src';
import { coachingOf, newWorld, ruledOf, setRules, type LeagueWorld } from '../../src/league';
import { physicsKey, standardPhysics, unbender } from '../../src/league/physics_change';
import { RULEBOOK, withRule } from '../../src/league/rulebook';
import { PHYSICS, physicsLayer, type PhysicsValues } from '../../src/league/sandbox/physics';
import { practiceTraits, traitKey } from '../../src/league/trait_practice';
import { franchiseOf, leagueOf, worldOf } from '../../src/league/saved';
import { rulesToLearn } from '../../src/league/store/rewind';
import { learnRules, learnWords, withLearned } from '../../src/client/league/learn';
import { DEFAULT_USAGE_CONFIG, physicsPractice } from '../../src/league/usage/config';
import { weekModel } from '../../src/league/usage/inseason';
import { usageModel } from '../../src/league/usage/model';
import type { TraitState } from '../../src/league/usage/traits';
import { draftPoints, practiceDue, practicing, usageModelOf, withSeasonStart } from '../../src/league/world';
import { SMALL, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL;
const leagueWith = (seed: number, rules: DeepPartial<GameConfig>): LeagueWorld => setRules(newWorld(smallFranchise(seed), { adaptive: true }), rules);
const practice = (w: LeagueWorld, over: Partial<typeof DEFAULT_USAGE_CONFIG.traits> = {}, before?: TraitState): TraitState | undefined => {
  const ruled = ruledOf(w, CFG), plain = ruledOf({ rules: standardPhysics(w.rules) }, CFG).game.engine;
  return practiceTraits({ franchise: w.franchise, ruled, rules: w.rules, plain, coaching: coachingOf(w, ruled.game), before }, w.franchise.clock.year, physicsPractice(over), 'physics');
};
const HOUSE: CustomRule = { when: [{ id: 'touchdown' }], then: { id: 'offensePoints', n: 1 } } as CustomRule;
/** Each dial at the far end of the range a person would plan for, whichever is not its standard. */
const far = (p: (typeof PHYSICS)[number]): PhysicsValues => ({ ...(p.group === 'Wind' ? { windSpeed: 10 } : {}), [p.id]: p.planned[1] !== p.standard ? p.planned[1] : p.planned[0] });

describe('what counts as a physics change', () => {
  it('a league that changed none practices nothing and is the same world', () => {
    const w = leagueWith(11, {});
    expect(physicsKey(w.rules)).toBeNull();
    expect(practiceDue(w)).toBe(false);
    expect(practice(w)).toBeUndefined();
    expect('physicsTraits' in withSeasonStart(w, quickLearn(CFG))).toBe(false);
    // A dial set to its standard is no change.
    expect(physicsKey({ qb: { ballSpeed: DEFAULT_GAME_CONFIG.qb.ballSpeed } })).toBeNull();
  });

  it('the rules around a play are not physics: house rules, the clock, the downs, kicks and formations', () => {
    const house = { customRules: { list: [HOUSE] } };
    expect(physicsKey(house)).toBeNull();
    expect(standardPhysics(house)).toEqual(house);
    for (const r of RULEBOOK) if (r.group !== 'Contact') for (const c of r.choices) expect(physicsKey(withRule({}, r, c.value)), r.id).toBeNull();
    // How a hit goes is physics, whoever offers the choice.
    for (const r of RULEBOOK) if (r.group === 'Contact') expect(physicsKey(withRule({}, r, 2)), r.id).not.toBeNull();
  });

  it('every dial but the field\'s is a change, each its own; house rules beside it change neither', () => {
    const keys = PHYSICS.map((p) => physicsKey(physicsLayer(far(p))));
    PHYSICS.forEach((p, i) => { if (p.group === 'Field') expect(keys[i], p.id).toBeNull(); else expect(keys[i], p.id).not.toBeNull(); });
    const some = keys.filter((k) => k !== null);
    expect(new Set(some).size).toBe(some.length);
    const both = deepMerge(physicsLayer({ topSpeed: 1.5 }) as GameConfig, { customRules: { list: [HOUSE] } }) as DeepPartial<GameConfig>;
    expect(physicsKey(both)).toBe(physicsKey(physicsLayer({ topSpeed: 1.5 })));
    expect(traitKey(both)).toBe(traitKey({ customRules: { list: [HOUSE] } }));
  });

  it('a snap with the physics taken out is the standard game\'s, to the last setting; what else the snap moved keeps its proportion', () => {
    const plain = CFG.game.engine, at = (e: DeepPartial<GameConfig>, ...l: Parameters<typeof resolveConfig>[1][]) => resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, e), ...l);
    for (const p of PHYSICS) {
      if (p.group === 'Field') continue;
      const ruled = deepMerge(plain as GameConfig, physicsLayer(far(p))) as DeepPartial<GameConfig>;
      expect(unbender(ruled, plain)(at(ruled)), p.id).toEqual(at(plain));
    }
    const ruled = deepMerge(plain as GameConfig, physicsLayer({ topSpeed: 2 })) as DeepPartial<GameConfig>, fast = at(ruled).disks.roles.RB.maxSpeed;
    const tired = unbender(ruled, plain)(at(ruled, { disks: { roles: { RB: { maxSpeed: fast * 0.9 } } } }));
    expect(tired.disks.roles.RB.maxSpeed).toBeCloseTo(at(plain).disks.roles.RB.maxSpeed * 0.9, 6);
    // Where the standard is none there is no proportion: what the snap states stands.
    const lat = deepMerge(plain as GameConfig, { yac: { lateral: { aiChancePerTick: 0.05 } } }) as DeepPartial<GameConfig>;
    expect(unbender(lat, plain)(at(lat, { yac: { lateral: { aiChancePerTick: 0.002 } } })).yac.lateral.aiChancePerTick).toBe(0.002);
    expect(unbender(lat, plain)(at(lat)).yac.lateral.aiChancePerTick).toBe(0);
  });
});

describe('practice after a physics change', () => {
  it('is seeded, plays runs and passes, and adds to the season before under the same physics only', { timeout: 300_000 }, () => {
    const small = { firstSnaps: 40, snaps: 20, minPaid: 0 }, w = leagueWith(11, physicsLayer({ topSpeed: 1.5 })), a = practice(w, small)!, other = leagueWith(11, physicsLayer({ topSpeed: 0.7 }));
    expect(practice(w, small)).toEqual(a);
    expect(a.snaps).toBe(80);
    expect(a.paid).toBeGreaterThan(0);
    expect(a.kinds['run']).toBeGreaterThan(0);
    expect(a.kinds['pass']).toBeGreaterThan(0);
    const seen = (t: TraitState): number => t.sums![0].RB![0]!;
    expect(seen(practice(w, small, a)!)).toBeCloseTo(seen(practice(w, { ...small, firstSnaps: 20 })!) + seen(a) * DEFAULT_USAGE_CONFIG.traits.memory, 0);
    expect(practice(other, { ...small, firstSnaps: 20 }, a)).toEqual(practice(other, { ...small, firstSnaps: 20 }));
  });

  it('a change no play meets is given up on early, and says nothing', { timeout: 120_000 }, () => {
    const t = practice(leagueWith(12, physicsLayer({ lateralSpeed: 30 })))!;
    expect(t.snaps).toBeLessThanOrEqual(3 * DEFAULT_USAGE_CONFIG.traits.lookEvery);
    expect([t.by, t.whole]).toEqual([{}, {}]);
  });

  it('a change that seldom shows is kept for next season once practiced long enough, and dropped when given up on sooner', { timeout: 120_000 }, () => {
    // Given up on after 50 of the 60 snaps asked for: nobody laterals.
    const w = leagueWith(12, physicsLayer({ lateralSpeed: 30 })), cfg = { firstSnaps: 60, maxSnaps: 60, minPaid: 12, lookEvery: 10 };
    const kept = practice(w, { ...cfg, keepSnaps: 40 })!, dropped = practice(w, { ...cfg, keepSnaps: 60 })!;
    expect([kept.snaps, !!kept.sums]).toEqual([100, true]);
    expect([dropped.snaps, !!dropped.sums]).toEqual([50, false]);
  });

  it('finds what winning the high point by height rewards: a tall receiver; and nothing where every play changes and no attribute counts for more', { timeout: 900_000 }, () => {
    const half = { firstSnaps: 500 }, t = practice(leagueWith(12, physicsLayer({ heightHighPoint: 3 })), half)!;
    expect(t.by.WR?.heightIn?.w).toBeGreaterThan(0);
    // Everybody a thousandth faster: no play ends the same to the inch, and nobody is worth more for it.
    const roles = Object.fromEntries(Object.entries(DEFAULT_GAME_CONFIG.disks.roles).map(([r, d]) => [r, { maxSpeed: d.maxSpeed * 1.001 }]));
    const none = practice(leagueWith(12, { disks: { roles } } as DeepPartial<GameConfig>), half)!;
    expect(none.paid).toBeGreaterThan(none.snaps / 2);
    expect([none.by, none.whole]).toEqual([{}, {}]);
  });

  it('a season\'s start practices house rules and physics each on its own, says which, and keeps both for the year', { timeout: 300_000 }, () => {
    const w = leagueWith(11, deepMerge(physicsLayer({ topSpeed: 1.5 }) as GameConfig, { customRules: { list: [HOUSE] } }) as DeepPartial<GameConfig>), cfg = quickLearn(CFG);
    const run = practicing(w, cfg), told: string[] = [];
    for (;;) {
      const r = run.next();
      if (!r.done) { told.push(r.value.traits!); continue; }
      expect(new Set(told)).toEqual(new Set(['rules', 'physics']));
      expect([r.value.traits!.key, r.value.physicsTraits!.key]).toEqual([traitKey(w.rules), physicsKey(w.rules)]);
      expect(practiceDue(r.value, cfg)).toBe(false);
      break;
    }
  });

  it('the file a page saves keeps it: nothing left to learn, and the league it opens as reads it', { timeout: 300_000 }, async () => {
    const w = leagueWith(11, physicsLayer({ topSpeed: 1.5 })), cfg = quickLearn(CFG), file = franchiseOf(w, null), told: string[] = [];
    const learned = await learnRules(file, cfg, (l) => told.push(learnWords(l))), saved = withLearned(file, learned);
    expect(told.some((t) => t.startsWith('Teams are practicing your physics changes'))).toBe(true);
    expect(told.join()).not.toContain('house rules');
    expect(leagueOf(saved)!.physicsTraits!.key).toBe(physicsKey(w.rules));
    expect(rulesToLearn(saved, cfg)).toBe(false);
    // Practiced against the league's own settings with the physics standard: the same as asked for directly.
    const ruled = ruledOf(w, cfg), ready = worldOf(saved), plain = ruledOf({ rules: standardPhysics(w.rules) }, cfg).game.engine;
    const direct = (over: Partial<typeof DEFAULT_USAGE_CONFIG.traits>) => practiceTraits({ franchise: ready.franchise, ruled, rules: w.rules, plain, coaching: coachingOf(ready, ruled.game), tendencies: ready.tendencies }, w.franchise.clock.year, physicsPractice({ ...cfg.traits, ...over }), 'physics');
    const kept = leagueOf(saved)!.physicsTraits!;
    expect(kept.sums).toBeDefined();
    expect(kept).toEqual(direct({}));
    // With the physics nudge, not the house rules'.
    expect(kept).toEqual(direct({ step: { rating: 40, heightIn: 6, weightLb: 45 } }));
    expect(kept.sums).not.toEqual(direct({ step: DEFAULT_USAGE_CONFIG.traits.step })!.sums);
  });

  it('a snap with a play that never ends (a pass still in the air when time runs out) is left out, not an error', { timeout: 300_000 }, () => {
    // Slow enough that nudged passes hang past the end of the snap, not so slow that the league's own games do.
    const t = practice(leagueWith(11, physicsLayer({ throwSpeed: 5 })), { firstSnaps: 100, maxSnaps: 100, minPaid: 0 })!;
    expect(t.snaps).toBe(200);
  });

  it('a man is worth more for what the physics reward, in the draft, the season and position value; with house rules under one cap; under other physics it is not read', () => {
    const w0 = leagueWith(11, physicsLayer({ heightHighPoint: 1 })), team = w0.franchise.league.teams[0]!.id, C = DEFAULT_USAGE_CONFIG.traits, man = Object.values(w0.franchise.players).find((p) => p.position === 'WR')!;
    const physicsTraits: TraitState = { version: 1, key: physicsKey(w0.rules)!, year: w0.franchise.clock.year, snaps: 1, kinds: {}, paid: 1, whole: { WR: 3000 }, by: { WR: { heightIn: { w: 5000, mean: 72 } } } };
    const of = (heightIn: number) => ({ ...man, id: 'x', heightIn }), m = usageModel(null, { physicsTraits });
    expect(m.attrPoints(null, 'WR', of(72))).toBe(0);
    expect(m.attrPoints(null, 'WR', of(74))).toBeCloseTo(0.005 * 2 * C.perEpa.rest, 2);
    expect(usageModel(null, { physicsTraits, traits: physicsTraits }).attrPoints(null, 'WR', of(80))).toBe(C.maxPoints);
    expect(m.leagueWeights().WR).toBeGreaterThan(usageModel(null).leagueWeights().WR);
    // In season (the weekly depth charts) and at the draft, the same number.
    expect(weekModel({ franchise: w0.franchise, usage: undefined, physicsTraits }, undefined).attrPoints(null, 'WR', of(74))).toBe(m.attrPoints(null, 'WR', of(74)));
    const w = { ...w0, physicsTraits }, tall = { ...man, heightIn: 75 }, f = { ...w.franchise, players: { ...w.franchise.players, [man.id]: tall } };
    expect(draftPoints(usageModelOf(w), f, [man.id])[team]![man.id]).toBeGreaterThan(0);
    expect(usageModelOf(setRules(w, physicsLayer({ heightHighPoint: 2 }))).attrPoints(null, 'WR', of(74))).toBe(0);
  });
});
