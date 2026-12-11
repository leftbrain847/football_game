import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, type GameConfig } from '../../engine/src';
import { RULEBOOK, ruleChanges, ruleGroups, rulesLog, ruleValue, ruleWords, standardOf, withRule, withRules } from '../../src/league/rulebook';

const rule = (id: string) => RULEBOOK.find((r) => r.id === id)!;

describe('the rulebook', () => {
  it('every rule is in the engine, its standard is one of its choices, and it has words', () => {
    for (const r of RULEBOOK) {
      expect(r.choices.map((c) => c.value)).toContain(standardOf(r));
      expect(ruleValue({}, r)).toBe(standardOf(r));
      expect(r.help.length).toBeGreaterThan(20);
      expect(r.help).not.toMatch(/EPA|yac|config/i);
      for (const p of r.paths) expect(p.reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], DEFAULT_GAME_CONFIG)).not.toBeUndefined();
    }
    expect(new Set(RULEBOOK.map((r) => r.id)).size).toBe(RULEBOOK.length);
    expect(ruleGroups().map((g) => g.group)).toEqual(['Game clock', 'Downs', 'Kicking', 'Contact', 'Formations', 'Formation house rules']);
  });

  it('sets a rule as an engine override, and takes it out again at standard', () => {
    const three = withRule({}, rule('downs'), 3);
    expect(three).toEqual({ sport: { series: { downsPerSeries: 3 } } });
    expect(ruleValue(three, rule('downs'))).toBe(3);
    expect(withRule(three, rule('downs'), 4)).toEqual({});
    const truck = withRule({}, rule('truck'), 2);
    expect(truck).toEqual({ body: { tackle: { carrierMass: 0.012, carrierMomentum: 0.024 } } });
    expect(ruleValue(truck, rule('truck'))).toBe(2);
    expect(withRule(truck, rule('truck'), 1)).toEqual({});
    // The engine reads it: the resolved game has three downs and double truck power.
    const c = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, withRules({}, { downs: 3, truck: 2, kickoffs: 'return' })) as GameConfig);
    expect(c.sport.series.downsPerSeries).toBe(3);
    expect(c.body.tackle.carrierMomentum).toBeCloseTo(0.024);
    expect(c.specialTeams.kickoff.mode).toBe('return');
  });

  it('changes and the log by year, in words', () => {
    const a = withRules({}, { downs: 3 }), b = withRules(a, { truck: 3, fieldGoal: 4 });
    expect(ruleChanges({}, a).map((c) => c.text)).toEqual(['Downs: 4 → 3']);
    expect(ruleChanges(a, b).map((c) => c.text)).toEqual(['Field goal: 3 pts → 4 pts', 'Truck power: Standard → Triple']);
    expect(ruleWords(rule('truck'), 1.3)).toBe('1.3×');
    const log = rulesLog([{ year: 2030, rules: {} }, { year: 2031, rules: a }, { year: 2032, rules: a }, { year: 2033, rules: b }], { year: 2034, rules: {} });
    expect(log.map((e) => e.year)).toEqual([2034, 2033, 2031]);
    expect(log[0]!.changes.map((c) => c.text)).toEqual(['Downs: 3 → 4', 'Field goal: 4 pts → 3 pts', 'Truck power: Triple → Standard']);
    expect(rulesLog([{ year: 2030, rules: {} }], { year: 2031, rules: {} })).toEqual([]);
  });
});
