/**
 * Adjusted overall (src/league/adjusted, docs/decisions/adjusted_overall.md): the measurement is seeded and exact where
 * nothing reads an attribute, recovers a planted effect, is kept by season and by rules, and the formula is the one
 * written down. `LONG=1` adds the heavy measurements behind the decision file's numbers (minutes).
 */
import { describe, expect, it } from 'vitest';
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { overallOf } from '../../src/franchise/ratings';
import type { Player } from '../../src/franchise/types';
import { DEFAULT_ADJUSTED_CONFIG, type AdjustedConfig } from '../../src/league/adjusted/config';
import { measure, measureGames, replayEpa, rulesKey, weightOf, weightsOfSums, type Sums } from '../../src/league/adjusted/measure';
import { tapeEpa } from '../../src/league/match';
import { gameFranchise, newSeason, startJob, withFilm } from '../../src/league/season';
import { adjustedOverall, overallWeights, positionMeans, seasonOfSums, weightHistory, weightsOf, withSeason, WEIGHT_UNIT, type AdjustedSeason, type AdjustedState, type Weights } from '../../src/league/adjusted/model';
import { ADJUSTED_COLUMN, correlation, payHistory, paysView, paysWeights, withAdjustedColumn } from '../../src/league/adjusted/view';
import { buildTable, sourceFromFranchise } from '../../src/franchise/explore';
import { ATTRIBUTE_KEYS, type AttributeKey } from '../../src/league/usage/attributes';
import { coachingOf, measured, newWorld, ruledOf, setRules, simYear, usageModelOf, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { SMALL, smallFranchise } from './fixtures';

const LONG = !!process.env.LONG;
const TINY: AdjustedConfig = { ...DEFAULT_ADJUSTED_CONFIG, games: 2, snapsPerGame: 5, draws: 1 };
const HURDLE_PAYS: DeepPartial<GameConfig> = { customRules: { list: [{ name: 'A hurdle pays', when: [{ id: 'move', n: 3 }], then: { id: 'offensePoints', n: 1 } }] } };
const at = (k: AttributeKey): number => ATTRIBUTE_KEYS.indexOf(k);
const inputOf = (w: LeagueWorld, cfg: LeagueSimConfig = SMALL) => ({ franchise: w.franchise, ruled: ruledOf(w, cfg), coaching: coachingOf(w), tendencies: w.tendencies });

/** A season of made-up weights: `set` gives [weight, error] in EPA a snap per point for the cells named, the rest 0 ± 1. */
function season(year: number, key: string, set: Partial<Record<string, [number, number]>>): AdjustedSeason {
  const w: AdjustedSeason['w'] = {}, se: AdjustedSeason['se'] = {};
  for (const pos of ['RB', 'WR'] as const) {
    w[pos] = ATTRIBUTE_KEYS.map((k) => Math.round((set[`${pos}:${k}`]?.[0] ?? 0) * WEIGHT_UNIT));
    se[pos] = ATTRIBUTE_KEYS.map((k) => Math.round((set[`${pos}:${k}`]?.[1] ?? 1) * WEIGHT_UNIT));
  }
  return { year, key, pairs: 100, keys: [...ATTRIBUTE_KEYS], w, se };
}
const stateOf = (...seasons: AdjustedSeason[]): AdjustedState => ({ version: 1, seasons });

describe('adjusted overall: the measurement', () => {
  const w = newWorld(smallFranchise(11), { adaptive: true });

  it('is seeded: the same league and settings give the same sums, another year other snaps', () => {
    const a = measure(inputOf(w), 2026, TINY), b = measure(inputOf(w), 2026, TINY), c = measure(inputOf(w), 2027, TINY);
    expect(a).toEqual(b);
    expect(a.pairs).toBe(TINY.games * TINY.snapsPerGame * TINY.draws);
    expect(c).not.toEqual(a);
    // Every attribute in the one list is measured at every position that took a snap.
    for (const cells of Object.values(a.cells)) expect(cells).toHaveLength(ATTRIBUTE_KEYS.length);
    expect(Object.keys(a.cells)).toEqual(expect.arrayContaining(['QB', 'RB', 'WR', 'OT', 'DE', 'LB', 'CB', 'S']));
  });

  it('plays the league\'s own teams, each once before any plays twice', () => {
    const games = measureGames(w.franchise, 2026, 4), teams = games.flatMap((g) => [g.home, g.away]);
    expect(new Set(teams).size).toBe(8);
    expect(measureGames(w.franchise, 2026, 4)).toEqual(games);
    expect(measureGames(w.franchise, 2027, 4)).not.toEqual(games);
  });

  it('an attribute no snap reads at a position is worth exactly nothing: the paired replays are the same snap', () => {
    const cfg = { ...DEFAULT_ADJUSTED_CONFIG, games: 2, snapsPerGame: 12, draws: 1 };
    // No scrimmage snap reads a linebacker's (or anyone's) kick power; nudged alone, both replays are identical.
    const sums = measure(inputOf(w), 2026, cfg, (_pos, key) => key === 'kickPower');
    for (const pos of ['LB', 'QB', 'WR', 'RB'] as const) {
      const cell = sums.cells[pos]![at('kickPower')]!;
      expect(cell[0]).toBeGreaterThan(0);
      expect(weightOf(cell)).toEqual({ w: 0, se: 0 });
    }
  });

  it('recovers a planted effect: with the engine\'s speed effect made seven times as large, a back\'s speed clearly pays', () => {
    // Sized so the planted weight stands far past the bar whatever the seed: over three years' seeds it measured
    // 0.91, 1.04 and 1.41 overall points a point at 7.7, 8.2 and 9.0 standard errors (the shipped engine: 0.08 to 0.30).
    const cfg = { ...DEFAULT_ADJUSTED_CONFIG, games: 8, snapsPerGame: 25, draws: 3 };
    const planted: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: deepMerge(SMALL.game.engine as GameConfig, { ratings: { effects: { speed: 0.9 } } }) as DeepPartial<GameConfig> } };
    const sums = measure({ ...inputOf(w), ruled: planted }, 2026, cfg, (pos, key) => pos === 'RB' && key === 'speed');
    const x = weightOf(sums.cells.RB![at('speed')]);
    expect(x.w / x.se).toBeGreaterThan(4);
    expect(x.w * DEFAULT_ADJUSTED_CONFIG.pointsPerEpa).toBeGreaterThan(0.5);
    // Nothing else was nudged, so nothing else has a weight.
    expect(weightOf(sums.cells.RB![at('hands')])).toEqual({ w: 0, se: 0 });
    expect(weightOf(sums.cells.WR![at('speed')])).toEqual({ w: 0, se: 0 });
  }, 120_000);

  it('a replay with nobody nudged is the league game\'s own snap, house-rule points included', () => {
    // Every designed run pays the offense 3: the tape's EPA carries the rule's points, and so must the replays.
    const rules: DeepPartial<GameConfig> = { customRules: { list: [{ name: 'Runs pay', when: [{ id: 'run' }], then: { id: 'offensePoints', n: 3 } }] } };
    for (const world of [w, setRules(w, rules)]) {
      const input = inputOf(world), teams = world.franchise.league.teams.map((t) => t.id), coaching = input.coaching!;
      const ctx = withFilm({ franchise: gameFranchise(world.franchise), game: input.ruled.game, coaching, learnBase: {} }, newSeason(world.franchise, input.ruled));
      const run = startJob(ctx, { home: teams[0]!, away: teams[1]!, seed: 5, injuries: [] });
      let sum = 0, snaps = 0;
      for (;;) {
        const next = run.peek();
        if (!next) break;
        if (next.kind === 'snap' && next.snap.kind === 'scrimmage') { sum += tapeEpa(replayEpa(next.snap, next.series, next.snap.setup, { ep: coaching.ep, rulePoints: true })); snaps++; }
        if (run.step().done) break;
      }
      const lines = Object.values(run.finish().tape.plays);
      expect(snaps).toBe(lines.reduce((n, l) => n + l[0], 0));
      expect(sum).toBe(lines.reduce((n, l) => n + l[5], 0));
      expect(snaps).toBeGreaterThan(20);
    }
  }, 120_000);

  it('a weight is the mean EPA difference per point, and its error the one chance gives', () => {
    // Two pairs, each nudged 40 points in all (±20): differences +0.8 and +0.4 → 0.6 / 40 a point.
    const cell: [number, number, number] = [40 * 40 * 2, 40 * 0.8 + 40 * 0.4, (40 * 0.8) ** 2 + (40 * 0.4) ** 2];
    const x = weightOf(cell);
    expect(x.w).toBeCloseTo(0.6 / 40, 12);
    expect(x.se).toBeCloseTo(Math.sqrt(0.8 ** 2 + 0.4 ** 2) / 2 / 40, 12);
    expect(weightOf(undefined)).toEqual({ w: 0, se: 0 });
    const sums: Sums = { pairs: 2, snaps: { RB: 2 }, cells: { RB: ATTRIBUTE_KEYS.map(() => cell) } };
    expect(weightsOfSums(sums).RB![0]).toEqual(x);
  });
});

describe('adjusted overall: kept by season and by rules', () => {
  it('the rules key follows the engine settings and house rules, and nothing else', () => {
    const base = newWorld(smallFranchise(11)), ruled = setRules(base, HURDLE_PAYS);
    expect(rulesKey(ruledOf(base, SMALL).game)).toBe(rulesKey(ruledOf(newWorld(smallFranchise(12)), SMALL).game));
    expect(rulesKey(ruledOf(ruled, SMALL).game)).not.toBe(rulesKey(ruledOf(base, SMALL).game));
    expect(rulesKey(ruledOf(base, SMALL).game)).not.toBe(rulesKey(ruledOf(base).game));
  });

  it('seasons under the same rules are read together by the inverse of their errors squared; a rule change starts over', () => {
    const s = stateOf(
      season(2026, 'a', { 'RB:speed': [0.009, 0.001] }),
      season(2027, 'b', { 'RB:speed': [0.002, 0.001], 'RB:jumping': [0.004, 0.002] }),
      season(2028, 'b', { 'RB:speed': [0.004, 0.002], 'RB:jumping': [0.006, 0.002] }),
    );
    const now = weightsOf(s)!;
    expect(now).toMatchObject({ year: 2028, seasons: 2, pairs: 200, key: 'b' });
    // 0.002 at error 0.001 counts four times 0.004 at error 0.002: (4 × 0.002 + 0.004) / 5.
    expect(now.by.RB!.speed!.w).toBeCloseTo(0.0024, 9);
    expect(now.by.RB!.speed!.se).toBeCloseTo(Math.sqrt(1 / (1e6 + 0.25e6)), 9);
    expect(now.by.RB!.jumping!.w).toBeCloseTo(0.005, 9);
    // As of 2026 only that season is read; one season at a time when the pool is 1.
    expect(weightsOf(s, 2026)!.by.RB!.speed!.w).toBeCloseTo(0.009, 9);
    expect(weightsOf(s, undefined, { ...DEFAULT_ADJUSTED_CONFIG, pool: 1 })!.by.RB!.speed!.w).toBeCloseTo(0.004, 9);
    expect(weightsOf(stateOf())).toBeNull();
    expect(weightsOf(undefined)).toBeNull();
  });

  it('the history reads back one attribute at one position season by season', () => {
    const s = stateOf(season(2026, 'a', { 'RB:jumping': [0.001, 0.002] }), season(2027, 'b', { 'RB:jumping': [0.008, 0.002] }));
    const h = weightHistory(s, 'RB', 'jumping');
    expect(h.map((x) => [x.year, x.key, Math.round(x.w * 1e6)])).toEqual([[2026, 'a', 1000], [2027, 'b', 8000]]);
    expect(h[0]!.clear).toBe(0);
    expect(h[1]!.z).toBeCloseTo(4, 9);
    expect(h[1]!.clear).toBeCloseTo(1 - (DEFAULT_ADJUSTED_CONFIG.minZ / 4) ** 2, 9);
  });

  it('what a skill is worth season by season: read as the page read it then, the last one what the page shows now', () => {
    const s = stateOf(
      season(2026, 'a', { 'RB:speed': [0.009, 0.001] }),
      season(2027, 'b', { 'RB:speed': [0.002, 0.001] }),
      season(2028, 'b', { 'RB:speed': [0.004, 0.002] }),
    );
    const h = payHistory(s, 'RB', 'speed'), k = DEFAULT_ADJUSTED_CONFIG.pointsPerEpa;
    expect(h.map((x) => [x.year, x.fresh, x.clear])).toEqual([[2026, false, true], [2027, true, false], [2028, false, true]]);
    // 2028 reads 2027 and 2028 together (the same rules), never 2026 (other rules).
    [0.009, 0.002, 0.0024].forEach((w, i) => expect(h[i]!.points).toBeCloseTo(k * w, 9));
    const now = paysWeights('RB', weightsOf(s)!);
    expect(h[2]!.points).toBe(now.weights.find((w) => w.key === 'speed')!.points);
    expect(h[2]!.error).toBe(now.weights.find((w) => w.key === 'speed')!.error);
    // A season with no reading of it doesn't swallow the change: the next reading carries the mark.
    const gap = stateOf(season(2026, 'a', { 'RB:speed': [0.009, 0.001] }), { ...season(2027, 'b', {}), w: {}, se: {} }, season(2028, 'b', { 'RB:speed': [0.004, 0.002] }));
    expect(payHistory(gap, 'RB', 'speed').map((x) => [x.year, x.fresh])).toEqual([[2026, false], [2028, true]]);
    expect(payHistory(undefined, 'RB', 'speed')).toEqual([]);
    expect(payHistory(s, 'K', 'speed')).toEqual([]);
  });

  it('a skill within noise is counted and listed apart, never dropped', () => {
    const w = paysWeights('RB', weightsOf(stateOf(season(2026, 'a', { 'RB:speed': [0.009, 0.001], 'RB:jumping': [0.002, 0.001] })))!);
    expect(w.weights.map((x) => x.key)).toEqual(['speed']);
    expect(w.hidden).toBe(w.noise.length);
    expect(w.noise.map((x) => x.key)).toEqual(ATTRIBUTE_KEYS.filter((k) => k !== 'speed'));
  });

  it('a season measured again under the same rules is added to itself, under other rules replaced; only the newest are kept', () => {
    let s: AdjustedState | undefined;
    for (const y of [2026, 2027, 2028]) s = withSeason(s, season(y, 'a', { 'RB:speed': [0.002, 0.001] }), 2);
    expect(s!.seasons.map((x) => x.year)).toEqual([2027, 2028]);
    // Again, same rules: the two are one, by the inverse of their errors squared, and the pairs add.
    const more = withSeason(s, season(2028, 'a', { 'RB:speed': [0.004, 0.002] }), 2).seasons[1]!;
    expect(more).toMatchObject({ year: 2028, pairs: 200, rounds: 2 });
    expect(more.w.RB![at('speed')]).toBe(2400);
    expect(more.se.RB![at('speed')]).toBe(Math.round(Math.sqrt(1 / (1e-6 + 0.25e-6))));
    // Other rules: the new measurement stands alone.
    const other = withSeason(s, season(2028, 'b', { 'RB:speed': [0.004, 0.002] }), 2).seasons[1]!;
    expect(other).toMatchObject({ key: 'b', pairs: 100 });
    expect(other.w.RB![at('speed')]).toBe(4000);
  });

  it('a measured league is measured again every offseason, and an unmeasured one never is', () => {
    const cfg: LeagueSimConfig = { ...SMALL, adjusted: TINY };
    const w0 = newWorld(smallFranchise(11));
    expect(simYear(w0, SMALL).adjusted).toBeUndefined();
    const w1 = measured(w0, SMALL, TINY);
    expect(w1.adjusted!.seasons.map((s) => s.year)).toEqual([w0.franchise.clock.year]);
    expect(w1.adjusted!.seasons[0]!.key).toBe(rulesKey(ruledOf(w0, SMALL).game, TINY));
    expect(measured(w0, SMALL, TINY).adjusted).toEqual(w1.adjusted);
    // Measured again the same season: other snaps, added (twice the pairs).
    const again = measured(w1, SMALL, TINY).adjusted!.seasons;
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ pairs: 2 * w1.adjusted!.seasons[0]!.pairs, rounds: 2 });
    expect(again[0]!.w).not.toEqual(w1.adjusted!.seasons[0]!.w);
    // Measuring changes nothing a game or a staff reads.
    expect({ ...w1, adjusted: undefined }).toEqual({ ...w0, adjusted: undefined });
    const w2 = simYear(w1, cfg);
    expect(w2.adjusted!.seasons.map((s) => s.year)).toEqual([w0.franchise.clock.year, w0.franchise.clock.year + 1]);
    // The league's games are the same with or without the measurement.
    const plain = simYear(w0, SMALL);
    expect({ ...w2, adjusted: undefined }).toEqual({ ...plain, adjusted: undefined });
    // The page: stale once the rules change, since the key no longer matches.
    const view = (w: LeagueWorld) => paysView(w.franchise, w.adjusted, ruledOf(w, SMALL).game, usageModelOf(w), TINY)!;
    expect(view(w2).stale).toBe(false);
    expect(view(setRules(w2, HURDLE_PAYS)).stale).toBe(true);
    expect(view(w2).positions.map((p) => p.pos)).toEqual(expect.arrayContaining(['QB', 'RB', 'WR', 'K']));
    const rb = view(w2).positions.find((p) => p.pos === 'RB')!;
    expect(rb.players.length).toBeGreaterThan(8);
    expect(rb.players.some((p) => p.teamScore !== null && p.depth === 1)).toBe(true);
    expect(rb.players.some((p) => p.pick !== null)).toBe(true);
    expect(paysView(w0.franchise, undefined, ruledOf(w0, SMALL).game, usageModelOf(w0))).toBeNull();
  }, 240_000);
});

describe('adjusted overall: the formula', () => {
  const f = smallFranchise(11), means = positionMeans(f), cfg = DEFAULT_ADJUSTED_CONFIG;
  const backs = Object.values(f.rosters).flatMap((r) => r.active).map((id) => f.players[id]!).filter((p) => p.position === 'RB');
  const weights = (set: Partial<Record<string, [number, number]>>): Weights => weightsOf(stateOf(season(2026, 'a', set)))!;
  const mean = (k: AttributeKey): number => means.RB!.mean[at(k)]!;

  it('with nothing measured, or nothing clear of noise, it is his overall', () => {
    const p = backs[0]!;
    expect(adjustedOverall(p, null, means)).toEqual({ overall: overallOf('RB', p.ratings), adjusted: overallOf('RB', p.ratings), parts: [] });
    // Twice its error is the bar itself: worth nothing.
    expect(adjustedOverall(p, weights({ 'RB:jumping': [0.004, 0.002] }), means).parts).toEqual([]);
    // A kicker has no weights: no scrimmage snap reads him.
    const k = Object.values(f.players).find((x) => x.position === 'K')!;
    expect(adjustedOverall(k, weights({ 'RB:jumping': [0.01, 0.001] }), means).adjusted).toBe(overallOf('K', k.ratings));
  });

  it('an attribute overall ignores counts at its measured worth, by how far he is from his position\'s mean', () => {
    const W = weights({ 'RB:jumping': [0.01, 0.001] }), clear = 1 - (cfg.minZ / 10) ** 2;
    for (const p of backs.slice(0, 6)) {
      const a = adjustedOverall(p, W, means), want = clear * cfg.pointsPerEpa * 0.01 * (p.ratings.jumping - mean('jumping'));
      expect(a.overall).toBe(overallOf('RB', p.ratings));
      expect(a.parts).toHaveLength(1);
      expect(a.parts[0]!.key).toBe('jumping');
      expect(a.parts[0]!.points).toBeCloseTo(want, 9);
      expect(a.adjusted).toBeCloseTo(Math.round((a.overall + want) * 10) / 10, 9);
    }
    // The position's adjusted overalls average its overalls: the parts sum to nothing over the men the means are of.
    const all = Object.values(f.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]).map((id) => f.players[id]!).filter((p) => p.position === 'RB');
    expect(all.reduce((s, p) => s + (adjustedOverall(p, W, means).parts[0]?.points ?? 0), 0)).toBeCloseTo(0, 6);
  });

  it('an attribute overall counts is moved from overall\'s weight to the measured one; height and weight count per inch and pound', () => {
    const own = overallWeights('RB');
    expect(Object.values(own).reduce((a, b) => a + b!, 0)).toBeCloseTo(1, 12);
    expect(own.speed).toBeCloseTo(2 / 12.5, 12);
    // A back who is not his position's mean in speed or weight (one is, to the point).
    const p = backs.find((x) => Math.abs(x.ratings.speed - mean('speed')) > 3 && Math.abs(x.weightLb - mean('weightLb')) > 3)!, clear = 1 - (cfg.minZ / 20) ** 2;
    // Measured exactly at what overall assumes: nothing moves.
    expect(adjustedOverall(p, weights({ 'RB:speed': [own.speed! / cfg.pointsPerEpa, own.speed! / cfg.pointsPerEpa / 20] }), means).adjusted).toBeCloseTo(overallOf('RB', p.ratings), 1);
    // Measured at twice that: one more overall's-worth of speed.
    const a = adjustedOverall(p, weights({ 'RB:speed': [(2 * own.speed!) / cfg.pointsPerEpa, own.speed! / cfg.pointsPerEpa / 10] }), means);
    // (Kept as whole millionths, so to the hundredth of a point.)
    expect(a.parts[0]!.points).toBeCloseTo(clear * own.speed! * (p.ratings.speed - mean('speed')), 2);
    const b = adjustedOverall(p, weights({ 'RB:weightLb': [0.001, 0.00005] }), means);
    expect(b.parts[0]!.points).toBeCloseTo(clear * cfg.pointsPerEpa * 0.001 * (p.weightLb - mean('weightLb')), 6);
  });

  it('is held to the cap, and the parts come largest first', () => {
    const tall: Pick<Player, 'position' | 'ratings' | 'heightIn' | 'weightLb'> = { ...backs[0]!, heightIn: 120 };
    const a = adjustedOverall(tall, weights({ 'RB:heightIn': [0.05, 0.001], 'RB:jumping': [0.0001, 0.00001] }), means);
    expect(a.adjusted).toBe(a.overall + cfg.maxPoints);
    expect(a.parts.map((x) => x.key)).toEqual(['heightIn', 'jumping']);
  });

  it('the Roster table gets an Adjusted overall column: blank until measured, then every player\'s number', () => {
    const base = buildTable(sourceFromFranchise(f));
    const blank = withAdjustedColumn(base, f, undefined);
    expect(blank.col.get('adj')).toBe(ADJUSTED_COLUMN);
    expect([...blank.num.get('adj')!].every(Number.isNaN)).toBe(true);
    const W = stateOf(season(2026, 'a', { 'RB:jumping': [0.01, 0.001] })), t = withAdjustedColumn(base, f, W);
    const i = t.ids.indexOf(backs[0]!.id);
    expect(t.num.get('adj')![i]).toBe(adjustedOverall(backs[0]!, weightsOf(W), means).adjusted);
    // The table it was given is untouched, and the other columns are the same.
    expect(base.col.has('adj')).toBe(false);
    expect(t.num.get('ovr')).toEqual(base.num.get('ovr'));
  });

  it('r is Pearson\'s', () => {
    expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 12);
    expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1, 12);
    expect(correlation([1, 2], [1, 2])).toBeNull();
    expect(correlation([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it('a kept season holds every attribute as whole millionths', () => {
    const sums: Sums = { pairs: 3, snaps: { RB: 3 }, cells: { RB: ATTRIBUTE_KEYS.map((_, i) => [1600, 1.6 * (i + 1), 2.56] as [number, number, number]) } };
    const s = seasonOfSums(sums, 2030, 'k');
    expect(s).toMatchObject({ year: 2030, key: 'k', pairs: 3, keys: [...ATTRIBUTE_KEYS] });
    expect(s.w.RB![1]).toBe(2000);
    expect(s.se.RB![1]).toBe(1000);
    expect(s.w.RB!.every(Number.isInteger)).toBe(true);
  });
});

describe.runIf(LONG)('adjusted overall: measured on whole leagues (LONG)', () => {
  it('prints a default season\'s measurement and its runtime', () => {
    const w = newWorld(smallFranchise(11), { adaptive: true }), t0 = Date.now();
    const sums = measure(inputOf(w, { ...SMALL, game: { ...SMALL.game, engine: { ...SMALL.game.engine, clock: { quarterSeconds: 900 } } } }), 2026);
    console.log(`pairs ${sums.pairs}, ${Date.now() - t0} ms`);
    for (const [pos, ws] of Object.entries(weightsOfSums(sums))) {
      const top = ws!.map((x, i) => ({ k: ATTRIBUTE_KEYS[i]!, z: x.se ? x.w / x.se : 0, p: x.w * 60 })).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 4);
      console.log(pos, top.map((x) => `${x.k} ${x.p.toFixed(2)} (z ${x.z.toFixed(1)})`).join(', '));
    }
    expect(sums.pairs).toBeGreaterThan(0);
  }, 1_800_000);
});
