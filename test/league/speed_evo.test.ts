import { beforeAll, describe, expect, it } from 'vitest';
import { afterSeason, newWorld, pendingJobs, playJob, ruledOf, startYear, withResults, type LeagueSeason, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_DEFENSE_EVO } from '../../src/league/adapt/defense_evo_config';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason } from '../../src/league/adapt/learn';
import type { LeagueSpeed } from '../../src/league/adapt/speed';
import { applySandbox } from '../../src/league/sandbox';
import { SMALL, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';
import { defenseMoved, offenseMoved } from './speed_measure';

/**
 * Adaptation speed with defenses that evolve switched on (docs/decisions/defenses_evolve.md): Off keeps a defense's whole
 * book as it is, and Slow, Normal and Fast draw up more in that order. Practices are short: what is tried is what's read.
 */
const E = DEFAULT_DEFENSE_EVO, base = quickLearn(SMALL);
const CFG: LeagueSimConfig = { ...base, game: { ...base.game, defenseEvo: { ...E, enabled: true, invent: { ...E.invent, snaps: 6, keepMargin: -9, screen: { ...E.invent.screen, snaps: 0 } } } } };
const QUICK = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 6, screen: { ...DEFAULT_ADAPT_CONFIG.invent.screen, snaps: 0 } } };
const rest = (w: LeagueWorld, s: LeagueSeason): LeagueWorld => afterSeason(w, s, ruledOf(w, CFG), CFG, undefined, QUICK);
const year = (w: LeagueWorld): { w: LeagueWorld; season: LeagueSeason } => {
  let j = startYear(w, CFG);
  while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  return { w: j.start, season: j.season };
};
let last: { w: LeagueWorld; season: LeagueSeason };
beforeAll(() => { const a = year(newWorld(smallFranchise(11), { adaptive: true })); last = year(rest(a.w, a.season)); }, 180_000);

const books = (w: LeagueWorld): unknown => Object.fromEntries(Object.entries(w.adapt!.staffs).map(([t, s]) => [t, s.defenseBook]));
const at = (speed: LeagueSpeed): { before: LeagueWorld; after: LeagueWorld } => { const before = applySandbox(last.w, { speed }); return { before, after: rest(before, last.season) }; };
const drew = (w: LeagueWorld): { tried: number; kept: number } => (w.history.at(-1)!.adapt as { defenses?: { tried: number; kept: number } }).defenses ?? { tried: 0, kept: 0 };

describe('adaptation speed, defenses evolving', () => {
  it('Off keeps every defense it has, tries, copies and drops none, and calls as it did; offenses go on as they do', () => {
    const n = at({}), d = at({ defense: 'off' });
    expect(Object.values(books(d.before) as Record<string, unknown[]>).every((b) => b.length > 0)).toBe(true);
    expect(books(d.after)).toEqual(books(d.before));
    expect(drew(d.after)).toEqual({ tried: 0, kept: 0 });
    for (const [t, s] of Object.entries(d.after.adapt!.staffs)) for (const [k, v] of Object.entries(s.decisions ?? {})) if (k.startsWith('evo@')) expect([t, k, v]).toEqual([t, k, d.before.adapt!.staffs[t]!.decisions![k]]);
    expect(defenseMoved(d.before.adapt!, d.after.adapt!)).toEqual({ scheme: 0, calls: 0, pack: 0 });
    // The offenses learn the same, asked on the same rosters (as speed.test.ts does): a defense that is Off drafts and cuts otherwise.
    const learned = (speed: LeagueSpeed, b: LeagueWorld) => adaptOffseason(applySandbox(n.after, { speed }).franchise, b.adapt!, last.season.tape, last.season.year + 1, b.rules, ruledOf(b, CFG).game, QUICK).adapt;
    expect(offenseMoved(d.before.adapt!, learned({ defense: 'off' }, d.before))).toEqual(offenseMoved(n.before.adapt!, learned({}, n.before)));
    expect(books(n.after)).not.toEqual(books(n.before));
  }, 60_000);

  it('Slow, Normal and Fast try more in that order; an offense switched off leaves defenses evolving', () => {
    const [slow, normal, fast] = (['slow', 'normal', 'fast'] as const).map((s) => drew(at({ defense: s }).after).tried) as [number, number, number];
    expect(slow).toBeGreaterThan(0);
    expect(normal).toBeGreaterThan(slow);
    expect(fast).toBeGreaterThan(normal);
    expect(drew(at({ offense: 'off' }).after).tried).toBe(normal);
  }, 60_000);
});
