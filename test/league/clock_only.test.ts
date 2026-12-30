/** A change to the game clock alone is not a new game: the staffs keep what they know. Any other rule still is one. */
import { describe, expect, it } from 'vitest';
import { newWorld } from '../../src/league';
import { adaptOffseason, DEFAULT_ADAPT_CONFIG, sameFootball } from '../../src/league/adapt/learn';
import { CLOCK_PRESETS } from '../../src/league/clock_presets';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league/config';
import { emptyTape } from '../../src/league/match';
import { RULEBOOK, withRule } from '../../src/league/rulebook';
import { smallFranchise } from './fixtures';

const clock = RULEBOOK.find((r) => r.id === 'clock')!, downs = RULEBOOK.find((r) => r.id === 'downs')!;
const key = (r: object): string => JSON.stringify(r);

describe('a clock-only rule change', () => {
  it('is the same football under every clock preset, and no other rule is', () => {
    const three = withRule({}, downs, 3);
    for (const p of CLOCK_PRESETS) {
      expect(sameFootball(key({}), key(withRule({}, clock, p.id)))).toBe(true);
      expect(sameFootball(key(withRule({}, clock, p.id)), key(withRule({}, clock, CLOCK_PRESETS[0]!.id)))).toBe(true);
      // Another rule changed with it, or already in force.
      expect(sameFootball(key({}), key(withRule(three, clock, p.id)))).toBe(false);
      expect(sameFootball(key(three), key(withRule(three, clock, p.id)))).toBe(true);
    }
    for (const r of RULEBOOK) if (r !== clock) for (const c of r.choices) { const k = key(withRule({}, r, c.value)); if (k !== '{}') expect(sameFootball('{}', k), r.id).toBe(false); }
    expect(sameFootball('{}', key({ customRules: { list: [{ when: [{ id: 'run' }], then: { id: 'offensePoints', n: 1 } }] } }))).toBe(false);
  });

  it('reads the same settings in any order, and nothing at all as a change', () => {
    expect(sameFootball('{"a":1,"b":{"c":2,"d":3}}', '{"b":{"d":3,"c":2},"a":1}')).toBe(true);
    expect(sameFootball('', '{}')).toBe(false);
  });

  it('fades film as an ordinary offseason does', () => {
    const w = newWorld(smallFranchise(11), { adaptive: true }), me = Object.keys(w.adapt!.staffs)[0]!, cfg = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 0 } };
    const a = { ...w.adapt!, staffs: Object.fromEntries(Object.entries(w.adapt!.staffs).map(([t, s]) => [t, { ...s, beliefs: { 'base.slants': [100, 10] as [number, number] } }])) };
    const kept = (rules: object): number => adaptOffseason(w.franchise, a, emptyTape(), 2028, rules, DEFAULT_LEAGUE_SIM_CONFIG.game, cfg).adapt.staffs[me]!.beliefs['base.slants']![0];
    expect(kept({})).toBe(100 * cfg.keep);
    expect(kept(withRule({}, clock, CLOCK_PRESETS[0]!.id))).toBe(100 * cfg.keep);
    expect(kept(withRule({}, downs, 3))).toBe(100 * cfg.keepOnRuleChange);
  });

  it('tries as many new plays as any offseason, and still fades what the clock itself decides', { timeout: 60_000 }, () => {
    const w = newWorld(smallFranchise(11), { adaptive: true }), me = Object.keys(w.adapt!.staffs)[0]!, a = { ...w.adapt!, wp: { sigma: 13.86, epWeight: 1, samples: {}, convert: { d1: [100, 60] as [number, number] } } };
    const run = (rules: object) => adaptOffseason(w.franchise, a, emptyTape(), 2028, rules, DEFAULT_LEAGUE_SIM_CONFIG.game, { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 1, screen: { snaps: 0, margin: 0 } } }, { teams: [me] });
    const plain = run({}), timed = run(withRule({}, clock, CLOCK_PRESETS[0]!.id)), ruled = run(withRule({}, downs, 3));
    expect(timed.report.tried).toBe(plain.report.tried);
    expect(ruled.report.tried).toBeGreaterThan(plain.report.tried);
    expect(timed.adapt.wp!.convert['d1']![0]).toBe(100 * DEFAULT_ADAPT_CONFIG.keepOnRuleChange);
    expect(plain.adapt.wp!.convert['d1']![0]).toBe(100 * DEFAULT_ADAPT_CONFIG.keep);
  });
});
