/** "Try it first" on a rule change (src/league/rule_trial.ts, src/client/league/rule_trial.ts): the same games under both rulebooks, and only clear changes told. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULE_TRIAL, TRIAL_COUNTS, trialRows, trialWords, type TrialLine } from '../../../src/league/rule_trial';
import { withRules } from '../../../src/league/rulebook';
import { runTrial } from '../../../src/client/league/rule_trial';
import { smallFranchise } from '../../league/fixtures';

const f = smallFranchise(31), short = { clock: { quarterSeconds: 150 } };
const line = (points: number, snaps = 100): TrialLine => ({ ...(Object.fromEntries(TRIAL_COUNTS.map((c) => [c.id, 1])) as TrialLine), points, snaps });

describe('what counts as a change', () => {
  it('a steady change is clear; the same average change with luck all over it is not', () => {
    const before = Array.from({ length: 24 }, () => line(40));
    const steady = trialRows(before, before.map((_, i) => line(43 + (i % 2)))), noisy = trialRows(before, before.map((_, i) => line(i % 2 ? 60 : 27)));
    expect(steady.find((r) => r.id === 'points')).toMatchObject({ before: 40, after: 43.5, clear: true });
    expect(noisy.find((r) => r.id === 'points')).toMatchObject({ after: 43.5, clear: false });
    expect(steady.filter((r) => r.clear).map((r) => r.id)).toEqual(['points']);
    expect(trialWords(steady[0]!)).toBe('Points 40.0 → 43.5 a game');
    expect(() => trialRows(before, before.slice(1))).toThrow(/same games/);
  });
});

describe('a trial', () => {
  const cfg = { ...DEFAULT_RULE_TRIAL, games: 3 }, here = { cfg, open: () => null };
  it('of the rules as they are changes nothing at all, game for game', async () => {
    const steps: number[] = [], rows = await runTrial(f, short, short, (d) => steps.push(d), () => false, here);
    for (const r of rows!) { expect(r.after).toBe(r.before); expect(r.clear).toBe(false); }
    expect(steps).toEqual([1, 2, 3, 4, 5, 6]);
  }, 60_000);

  it('plays each side under its own rules, and stops when the page is left', async () => {
    const rows = await runTrial(f, short, withRules(short, { downs: 3 }), () => {}, () => false, here);
    expect(rows!.some((r) => r.after !== r.before)).toBe(true);
    expect(await runTrial(f, short, short, () => {}, () => true, here)).toBeNull();
  }, 60_000);
});
