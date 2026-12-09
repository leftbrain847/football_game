import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, type GameConfig } from '../../engine/src';
import {
  DEFAULT_GAUNTLET,
  GAUNTLET_SPECS,
  PICK_ORDER,
  addAttempt,
  addSpend,
  attemptSeed,
  dailyGauntlet,
  draftProblems,
  emptyGauntletHistory,
  gauntletLineup,
  newRun,
  readGauntletHistory,
  recordRun,
  runState,
  shareText,
  simSnapStage,
  spendCost,
  spendProblems,
  stageGoal,
  stageLayer,
  type Gauntlet,
  type GauntletConfig,
} from '../../src/league/gauntlet';

const DATE = '2026-12-07';
/** A gauntlet with the config's own tries and words (the rules the spec-level overrides sit on). */
const CLASSIC = { id: 'classic', title: 'Classic', salt: 1, stages: GAUNTLET_SPECS.breaking.stages.slice(0, 10) };
/** The first players at each spot of the pool, in pick order. */
const firstPicks = (g: Gauntlet): string[] => {
  const used = new Set<string>();
  return PICK_ORDER.map((pos) => { const p = g.pool.find((x) => x.pos === pos && !used.has(x.id))!; used.add(p.id); return p.id; });
};

describe('the Daily Gauntlet', () => {
  it('same date, same gauntlet; other dates and the two specs differ; the pool is shared that day', () => {
    const a = dailyGauntlet(DATE), b = dailyGauntlet(DATE);
    expect(a).toEqual(b);
    expect(dailyGauntlet('2026-12-08').seed).not.toBe(a.seed);
    const s = dailyGauntlet(DATE, GAUNTLET_SPECS.season);
    expect(s.pool).toEqual(a.pool);
    expect(s.stages.every((x) => x.kind === 'season')).toBe(true);
    expect(() => dailyGauntlet('soon')).toThrow();
  });

  it('the pool is wild: bodies and ratings far past the standard, every man strong somewhere and weak somewhere', () => {
    const pools = ['2026-12-07', '2026-12-08', '2026-12-09'].flatMap((d) => dailyGauntlet(d).pool);
    const w = pools.map((p) => p.weightLb), speed = pools.map((p) => p.ratings.speed);
    expect(Math.max(...w) - Math.min(...w)).toBeGreaterThan(250);
    expect(Math.max(...speed)).toBeGreaterThan(110);
    expect(Math.min(...speed)).toBeLessThan(50);
    for (const p of pools) {
      expect(Number.isFinite(p.heightIn) && Number.isFinite(p.weightLb)).toBe(true);
      expect(p.weightLb).toBeGreaterThanOrEqual(DEFAULT_GAUNTLET.variance.weightLb[0]);
      expect(p.weightLb).toBeLessThanOrEqual(DEFAULT_GAUNTLET.variance.weightLb[1]);
      expect(Object.values(p.ratings).every(Number.isFinite)).toBe(true);
    }
    expect(pools.filter((p) => p.pos === 'WR')).toHaveLength(3 * DEFAULT_GAUNTLET.pool.WR);
  });

  it('stages: 1 bend early, never more than 3, from different groups, each badge 0–3 words; legal configs', () => {
    for (const date of ['2026-12-07', '2026-12-08', '2027-03-14', '2027-07-01']) {
      for (const spec of Object.values(GAUNTLET_SPECS)) {
        const g = dailyGauntlet(date, spec);
        expect(g.stages[0]!.bends).toHaveLength(1);
        g.stages.forEach((s, i) => {
          expect(s.bends.length).toBe(spec.stages[i]!.bends);
          expect(s.bends.length).toBeLessThanOrEqual(3);
          expect(new Set(s.bends.map((b) => b.group)).size).toBe(s.bends.length);
          for (const b of s.bends) { expect(b.kinds).toContain(s.kind); expect(b.badge.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(3); expect(b.icon).not.toBe(''); }
          const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, stageLayer(s) as GameConfig));
          if (s.spot) {
            expect(cfg.sport.series.startYardsToGoal).toBe(s.spot.yardsToGoal);
            expect(s.spot.yardsToGoal).toBeLessThan(cfg.sport.field.lengthYds);
            expect(s.spot.distance).toBeLessThanOrEqual(s.spot.yardsToGoal);
            expect(stageGoal(s)).toMatch(/^(Gain|Score)/);
          }
        });
      }
    }
  });

  it('every snap stage plays a finite snap with the drafted team, and the same seed gives the same snap', () => {
    const g = dailyGauntlet(DATE), picks = firstPicks(g);
    for (const s of g.stages) {
      const r = simSnapStage(g, s, picks, attemptSeed(g, s.index, 1));
      expect(Number.isFinite(r.yards)).toBe(true);
      expect(typeof r.outcome).toBe('string');
      if (s.index < 2) expect(simSnapStage(g, s, picks, attemptSeed(g, s.index, 1))).toEqual(r);
    }
  });

  it('the lineup starts your five at QB, X, Z, Y and RB with their bodies; bad drafts are refused', () => {
    const g = dailyGauntlet(DATE), picks = firstPicks(g);
    const l = gauntletLineup(g.pool, picks);
    expect([l.slots.QB[0]!.id, l.slots.X[0]!.id, l.slots.Z[0]!.id, l.slots.Y[0]!.id, l.slots.RB[0]!.id]).toEqual(picks);
    expect(l.slots.RB[0]!.body!.weightLb).toBe(g.pool.find((p) => p.id === picks[4])!.weightLb);
    expect(draftProblems(g.pool, picks)).toEqual([]);
    expect(draftProblems(g.pool, [picks[1]!, ...picks.slice(1)]).length).toBeGreaterThan(0);
    expect(draftProblems(g.pool, picks.slice(0, 4)).length).toBeGreaterThan(0);
    expect(() => newRun(g, picks.slice(0, 4))).toThrow();
  });

  it('Breaking Football: 40 levels easing in from 1 bend to 3, a first down or a touchdown, 5 lives a run', () => {
    const g = dailyGauntlet(DATE, GAUNTLET_SPECS.breaking);
    expect(g.stages).toHaveLength(40);
    expect(g.stages.map((s) => s.bends.length).slice(0, 10)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3, 3]);
    expect(g.stages.slice(10).every((s) => s.bends.length === 3)).toBe(true);
    expect(g.stages.every((s) => s.kind === 'snap')).toBe(true);
    expect(g.stages.every((s) => /^(Gain|Score)/.test(stageGoal(s)))).toBe(true);
    let run = newRun(g, firstPicks(g));
    for (let i = 0; i < 4; i++) run = addAttempt(g, run, { cleared: false, outcome: 'continue' });
    run = addAttempt(g, run, { cleared: true, outcome: 'touchdown' });
    expect(runState(g, run)).toMatchObject({ over: false, cleared: 1, triesLeft: 1 });
    run = addAttempt(g, run, { cleared: false, outcome: 'continue' });
    expect(runState(g, run)).toMatchObject({ over: true, fell: 1 });
  });

  it('tries refill per stage by default; a shared pool when configured; the run ends when they run out', () => {
    const g = dailyGauntlet(DATE, CLASSIC);
    let run = newRun(g, firstPicks(g));
    run = addAttempt(g, run, { cleared: false, outcome: 'continue' });
    run = addAttempt(g, run, { cleared: true, outcome: 'firstDown' });
    let st = runState(g, run);
    expect(st).toMatchObject({ cleared: 1, stage: 1, nextTry: 1, triesLeft: 3, over: false, tries: [2] });
    expect(run.attempts.map((a) => [a.stage, a.n, a.seed])).toEqual([[0, 1, attemptSeed(g, 0, 1)], [0, 2, attemptSeed(g, 0, 2)]]);
    for (let i = 0; i < 3; i++) run = addAttempt(g, run, { cleared: false, outcome: 'continue' });
    st = runState(g, run);
    expect(st).toMatchObject({ over: true, fell: 1, cleared: 1 });
    expect(() => addAttempt(g, run, { cleared: true, outcome: 'touchdown' })).toThrow();
    const shared: GauntletConfig = { ...DEFAULT_GAUNTLET, tries: { mode: 'shared', perStage: 3, shared: 4 } };
    expect(runState(g, run, shared)).toMatchObject({ over: true, triesLeft: 0 }); // 4 misses of a shared 4
    expect(runState(g, run, { ...shared, tries: { ...shared.tries, shared: 5 } })).toMatchObject({ over: false, triesLeft: 1, cleared: 1 });
  });

  it('XP: earned per clear (every 2 snap stages), spent with a rising cost, caps hold, same spends same team', () => {
    const g = dailyGauntlet(DATE), X = DEFAULT_GAUNTLET.xp;
    let run = newRun(g, firstPicks(g));
    expect(runState(g, run).xp.earned).toBe(0);
    run = addAttempt(g, run, { cleared: true, outcome: 'firstDown' });
    expect(runState(g, run).xp.earned).toBe(0);
    run = addAttempt(g, run, { cleared: true, outcome: 'touchdown' });
    expect(runState(g, run).xp.earned).toBe(X.snapAmount);
    expect(spendCost(0, 5)).toBe(5);
    expect(spendCost(5, 1)).toBe(X.cost.base + X.cost.step);
    const s = { afterStage: 2, pick: 4, group: 'athletic' as const, points: 6 };
    expect(spendProblems(g, run, s)).toContain('Not enough XP.');
    run = addSpend(g, run, { ...s, points: 5 });
    expect(runState(g, run).xp).toEqual({ earned: X.snapAmount, spent: 5, left: X.snapAmount - 5 });
    expect(spendProblems(g, run, { ...s, afterStage: 1, points: 1 })).toContain('Spend between stages.');
    expect(spendProblems(g, run, { ...s, group: 'passing', pick: 1, points: 1 })).toContain('He has no ratings in that group.');
    const rich: GauntletConfig = { ...DEFAULT_GAUNTLET, xp: { ...X, snapAmount: 1000 } };
    expect(spendProblems(g, run, { ...s, points: X.maxPerGroup }, rich)).toContain(`At most ${X.maxPerGroup} points on one group of one player.`);
    // The spend counts in the lineup: his speed up by 5, the same every time.
    const before = gauntletLineup(g.pool, run.picks).slots.RB[0]!, after = gauntletLineup(g.pool, run.picks, run.spends).slots.RB[0]!;
    expect(after.ratings.speed - before.ratings.speed).toBe(5);
    expect(gauntletLineup(g.pool, run.picks, run.spends)).toEqual(gauntletLineup(g.pool, run.picks, run.spends));
  });

  it('share text has no names; the best run per day is kept', () => {
    const g = dailyGauntlet(DATE);
    let run = newRun(g, firstPicks(g));
    run = addAttempt(g, run, { cleared: true, outcome: 'firstDown' });
    for (let i = 0; i < 5; i++) run = addAttempt(g, run, { cleared: false, outcome: 'continue' });
    const text = shareText(g, runState(g, run));
    expect(text).toContain('Breaking Football · Dec 7');
    expect(text).toContain('Level 1 of 40');
    expect(text).toContain('🟩🟥');
    for (const p of g.pool) expect(text).not.toContain(p.lastName);
    expect(text).not.toMatch(/https?:/);
    const h1 = recordRun(emptyGauntletHistory(), g, run);
    expect(h1.best).toBe(true);
    const worse = recordRun(h1.history, g, { ...run, attempts: run.attempts.slice(1) });
    expect(worse.best).toBe(false);
    expect(readGauntletHistory(JSON.stringify(h1.history))).toEqual(h1.history);
    expect(readGauntletHistory('{"best":{"x":{"depth":"a"}}}')).toEqual(emptyGauntletHistory());
    expect(readGauntletHistory('nope')).toEqual(emptyGauntletHistory());
  });
});

describe('Share text on a long run', () => {
  it('lists up to 12 squares, then counts them', async () => {
    const { runSquares } = await import('../../src/league/gauntlet');
    expect(runSquares({ tries: [1, 2, 3], fell: null })).toBe('🟩🟨🟧');
    expect(runSquares({ tries: [...Array(18).fill(1), 2, 2, 4], fell: 21 })).toBe('🟩×18 🟨×2 🟧×1 🟥');
  });
});

describe('XP words', () => {
  it('say the rule and the sum', async () => {
    const { xpWords } = await import('../../src/client/gauntlet/screen');
    expect(xpWords(5, { earned: 12, spent: 0, left: 12 })).toBe('XP: +6 for every 2 levels cleared. 5 cleared = 2 × 6 = 12 earned.');
    expect(xpWords(4, { earned: 12, spent: 5, left: 7 })).toContain('12 earned, 5 spent, 7 left');
  });
});
