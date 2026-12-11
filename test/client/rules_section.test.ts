/**
 * One Rules section in League setup (J, 2026-12-11): the summary line on its card, and every entry to League rules
 * (League setup, the hub's tile, the League section's link) reaching the same editors as tabs of one screen.
 */
import { describe, expect, it } from 'vitest';
import { startFranchise } from '../../src/franchise';
import { applySetup } from '../../src/league/lab/setup';
import { SANDBOX_PRESETS } from '../../src/league/sandbox';
import { rulesSummary, setupChanges, SUMMARY_NAMED } from '../../src/client/lab/rules_summary';
import { sandboxTabs } from '../../src/client/sandbox/tabs';

describe('the Rules card’s summary line', () => {
  it('says nothing is bent for the standard rules', () => {
    const s0 = startFranchise(5, 'pre_draft');
    expect(setupChanges(s0, {})).toEqual([]);
    expect(rulesSummary(setupChanges(s0, {}))).toBe('The standard rules. Nothing bent.');
    expect(rulesSummary(setupChanges(applySetup(s0, {}), {}))).toBe('The standard rules. Nothing bent.');
  });

  it('counts each bend once and names it: rulebook, physics, house rules, bodies, coaches, laterals', () => {
    const s0 = startFranchise(5, 'pre_draft');
    const one = applySetup(s0, {}, { downs: 3 });
    expect(rulesSummary(setupChanges(one, {}))).toBe('1 rule bent: Downs: 4 → 3.');
    const giants = SANDBOX_PRESETS.find((p) => p.id === 'giants')!;
    const sandbox = { ...giants.settings, aiLaterals: 0.05 };
    const s = applySetup(s0, sandbox, { downs: 3 });
    const changes = setupChanges(s, sandbox);
    expect(changes[0]).toBe('Downs: 4 → 3');
    expect(changes).toContain(`Bodies reshaped: ${Object.keys(giants.settings.players!).join(', ')}`);
    expect(changes).toContain('AI ball carriers lateral (5% a tick)');
    expect(changes.length).toBeGreaterThan(SUMMARY_NAMED);
    expect(rulesSummary(changes)).toBe(`${changes.length} rules bent: ${changes.slice(0, SUMMARY_NAMED).join(' · ')} · and ${changes.length - SUMMARY_NAMED} more.`);
  });

  it('names up to the limit without "and more"', () => {
    expect(rulesSummary(['a', 'b'])).toBe('2 rules bent: a · b.');
    expect(rulesSummary(['a', 'b', 'c'])).toBe('3 rules bent: a · b · c.');
    expect(rulesSummary(['a', 'b', 'c', 'd'])).toBe('4 rules bent: a · b · c · and 1 more.');
  });
});

describe('every entry reaches the same editors', () => {
  it('in a league (League setup, the hub’s League rules tile, the League section’s link) one screen holds them all, the rulebook first', () => {
    expect(sandboxTabs(true).map((t) => t.id)).toEqual(['rulebook', 'presets', 'players', 'rules', 'physics', 'coaches']);
  });
  it('outside a league (the title screen’s Sandbox, exhibition games) the plain Sandbox, as before', () => {
    expect(sandboxTabs(false).map((t) => t.id)).toEqual(['presets', 'rules', 'physics']);
  });
});
