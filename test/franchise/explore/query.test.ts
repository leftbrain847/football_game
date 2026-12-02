import { describe, expect, it } from 'vitest';
import { RATING_KEYS } from '../../../engine/src';
import { baselineRatings, fitAt, overallOf, POSITIONS } from '../../../src/franchise';
import {
  blendScores, bucketOf, buildTable, sourceFromFranchise, display, filterRows, fitColumnId, formatValue, percentiles, ranks, rowsInRange, similarTo, sortRows,
  type Filter, type Table,
} from '../../../src/franchise/explore';
import { bigLeague, player, smallSource } from './fixture';

const small = (): Table => buildTable(smallSource([
  player('a', { position: 'RB', weightLb: 200, heightIn: 70, ratings: { ...baselineRatings('RB'), speed: 92 }, draft: { year: 2022, round: 6, pick: 3, teamId: 'T1' } }),
  player('b', { position: 'OG', weightLb: 320, heightIn: 77, ratings: { ...baselineRatings('OG'), speed: 60 } }),
  player('c', { position: 'OG', weightLb: 310, heightIn: 76, ratings: { ...baselineRatings('OG'), speed: 60 } }),
  player('d', { position: 'CB', weightLb: 190, heightIn: 71, ratings: { ...baselineRatings('CB'), speed: 95 } }),
], { teams: { d: null } }));
const ids = (t: Table, rows: ArrayLike<number>): string[] => Array.from(rows, (r) => t.ids[r]!);

describe('the table', () => {
  it('has a column for every rating, measurable, fit and the player facts', () => {
    const t = small();
    for (const k of RATING_KEYS) expect(t.col.get(k)?.group).toBe('ratings');
    for (const p of POSITIONS) expect(t.col.get(fitColumnId(p))?.group).toBe('fit');
    for (const c of ['name', 'pos', 'team', 'age', 'exp', 'ovr', 'pot', 'upside', 'height', 'weight', 'bmi', 'draftRound', 'bestPos', 'bestFit', 'fitGain']) expect(t.col.has(c)).toBe(true);
    expect(t.col.has('salary')).toBe(false);
    expect(t.col.has('workEthic')).toBe(false);
  });

  it('fills values: age from the season, free agents as FA, undrafted as UDFA, height in feet', () => {
    const t = small();
    expect(t.num.get('age')![0]).toBe(26);
    expect(t.text.get('team')![3]).toBe('FA');
    expect(display(t, 'draftRound', 0)).toBe('6');
    expect(display(t, 'draftRound', 1)).toBe('UDFA');
    expect(display(t, 'height', 1)).toBe('6\'5"');
    expect(formatValue(t.col.get('ovr')!, NaN)).toBe('–');
  });

  it('fit columns are the fit model\'s overall; best position and the gain from moving follow', () => {
    const t = small(), p = t.players[0]!;
    for (const pos of POSITIONS) expect(t.num.get(fitColumnId(pos))![0]).toBe(fitAt(p, pos).overall);
    const best = Math.max(...POSITIONS.map((pos) => fitAt(p, pos).overall));
    expect(t.num.get('bestFit')![0]).toBe(best);
    expect(t.num.get('fitGain')![0]).toBe(best - fitAt(p, 'RB').overall);
    expect(t.num.get('ovr')![0]).toBe(overallOf('RB', p.ratings));
    expect(t.num.get('fitHere')![0]).toBe(fitAt(p, 'RB').overall);
  });

  it('"once learned" columns use full familiarity at his best other position', () => {
    const t = small(), p = t.players[0]!;
    const learned = POSITIONS.filter((x) => x !== 'RB').map((pos) => fitAt(p, pos, { reps: { [pos]: 10_000 } }).overall);
    expect(t.num.get('learnFit')![0]).toBe(Math.max(...learned));
    expect(t.text.get('learnPos')![0]).not.toBe('RB');
    expect(t.num.get('learnGain')![0]).toBe(t.num.get('learnFit')![0]! - fitAt(p, 'RB').overall);
  });

  it('fit columns match the fit model on every player of a generated league (sampled), and fill only when read', () => {
    const { state } = bigLeague();
    const t = buildTable(sourceFromFranchise(state));
    expect(Number.isNaN(t.num.get('speed')![0]!)).toBe(false);
    const fit = t.num.get(fitColumnId('RB'))!;
    for (let i = 0; i < t.n; i += 37) for (const pos of POSITIONS) expect(t.num.get(fitColumnId(pos))![i], `${t.ids[i]} at ${pos}`).toBe(fitAt(t.players[i]!, pos).overall);
    expect(Number.isNaN(fit[0]!)).toBe(false);
  });

  it('uses a supplied fit model (the seam) instead of the default', () => {
    const t = buildTable(smallSource([player('a')], { fit: (_p, pos) => (pos === 'TE' ? 90 : 40) }));
    expect(t.text.get('bestPos')![0]).toBe('TE');
    expect(t.num.get('fitGain')![0]).toBe(50);
  });

  it('hidden ratings show as ranges and every number uses the middle, never the truth', () => {
    const truth = player('a', { ratings: { ...baselineRatings('RB'), speed: 99 } });
    const t = buildTable(smallSource([truth, player('b')], { knowledge: (p) => (p.id === 'a' ? { ratings: { speed: { lo: 70, hi: 80 } }, potential: { lo: 60, hi: 90 }, personality: { workEthic: { lo: 40, hi: 60 } } } : null) }));
    expect(t.num.get('speed')![0]).toBe(75);
    expect(display(t, 'speed', 0)).toBe('70–80');
    expect(display(t, 'speed', 1)).toBe(String(baselineRatings('RB').speed));
    expect(display(t, 'pot', 0)).toBe('60–90');
    expect(t.num.get('ovr')![0]).toBe(overallOf('RB', { ...truth.ratings, speed: 75 }));
    expect(t.num.get(fitColumnId('RB'))![0]).toBe(fitAt({ ...truth, ratings: { ...truth.ratings, speed: 75 } }, 'RB').overall);
    expect(display(t, 'workEthic', 0)).toBe('40–60');
    expect(Number.isNaN(t.num.get('workEthic')![1]!)).toBe(true);
  });

  it('adds contract and stats columns only when there is data (the season sim seam)', () => {
    const t = buildTable(smallSource([player('a', { contract: { startYear: 2025, salaries: [1000, 1200, 1500], guaranteed: 800, signingBonus: 100 } }), player('b')], {
      stats: { columns: [{ id: 'rushYds', label: 'Rushing yards', short: 'RYd', group: 'season', better: 'high', decimals: 0 }], get: (id) => (id === 'a' ? { rushYds: 812 } : undefined) },
    }));
    expect(t.num.get('salary')![0]).toBe(1200);
    expect(t.num.get('yearsLeft')![0]).toBe(2);
    expect(t.num.get('moneyLeft')![0]).toBe(2700);
    expect(display(t, 'salary', 0)).toBe('$1.2M');
    expect(Number.isNaN(t.num.get('salary')![1]!)).toBe(true);
    expect(t.num.get('rushYds')![0]).toBe(812);
    expect(display(t, 'rushYds', 1)).toBe('–');
  });

  it('is deterministic: the same league builds the same table', () => {
    const a = small(), b = small();
    for (const c of a.columns) expect([...(b.num.get(c.id) ?? b.text.get(c.id)!)]).toEqual([...(a.num.get(c.id) ?? a.text.get(c.id)!)]);
  });
});

describe('filters', () => {
  it('ranges are inclusive and either end may be open', () => {
    const t = small();
    expect(ids(t, filterRows(t, [{ kind: 'range', col: 'weight', min: 310 }]))).toEqual(['b', 'c']);
    expect(ids(t, filterRows(t, [{ kind: 'range', col: 'weight', max: 200 }]))).toEqual(['a', 'd']);
    expect(ids(t, filterRows(t, [{ kind: 'range', col: 'weight', min: 200, max: 310 }]))).toEqual(['a', 'c']);
    expect(ids(t, rowsInRange(t, 'weight', 195, 205))).toEqual(['a']);
  });

  it('sets match (or exclude) values; text searches names in any case', () => {
    const t = small();
    expect(ids(t, filterRows(t, [{ kind: 'set', col: 'pos', values: ['OG', 'CB'] }]))).toEqual(['b', 'c', 'd']);
    expect(ids(t, filterRows(t, [{ kind: 'set', col: 'pos', values: ['OG'], not: true }]))).toEqual(['a', 'd']);
    expect(ids(t, filterRows(t, [{ kind: 'text', col: 'name', q: 'TEST C' }]))).toEqual(['c']);
    expect(ids(t, filterRows(t, [{ kind: 'text', col: 'name', q: '  ' }])).length).toBe(4);
  });

  it('combines conditions (and), percentile ranges, and skips filters on unknown columns', () => {
    const t = small();
    const f: Filter[] = [{ kind: 'set', col: 'pos', values: ['OG'] }, { kind: 'range', col: 'weight', min: 315 }, { kind: 'range', col: 'nope', min: 1 }];
    expect(ids(t, filterRows(t, f))).toEqual(['b']);
    expect(ids(t, filterRows(t, [{ kind: 'range', col: 'speed', min: 60, scale: 'pct' }]))).toEqual(['a', 'd']);
    expect(ids(t, filterRows(t, [{ kind: 'range', col: 'pos', min: 1 }])).length).toBe(4);
  });
});

describe('percentiles, ranks and sorting', () => {
  it('percentiles run 0–100 with ties sharing; "lower is better" columns flip; scope can be the position', () => {
    const t = small();
    const near = (a: Float64Array, b: number[]): void => b.forEach((v, i) => expect(a[i]).toBeCloseTo(v, 9));
    near(percentiles(t, 'weight'), [100 / 3, 100, 200 / 3, 0]);
    near(percentiles(t, 'speed'), [200 / 3, 100 / 6, 100 / 6, 100]);
    expect(Array.from(percentiles(t, 'weight', 'position'))).toEqual([50, 100, 0, 50]);
    expect(bucketOf(100, 9)).toBe(8);
    expect(bucketOf(0, 9)).toBe(0);
    expect(bucketOf(NaN, 9)).toBe(-1);
  });

  it('ranks: 1 is best, ties share', () => {
    const t = small();
    expect(Array.from(ranks(t, 'speed'))).toEqual([2, 3, 3, 1]);
  });

  it('sorts by any column either way, text in position order, missing values last', () => {
    const t = small();
    expect(ids(t, sortRows(t, [0, 1, 2, 3], { by: 'col', col: 'weight', dir: 'desc' }))).toEqual(['b', 'c', 'a', 'd']);
    expect(ids(t, sortRows(t, [0, 1, 2, 3], { by: 'col', col: 'pos', dir: 'asc' }))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(t, sortRows(t, [0, 1, 2, 3], { by: 'col', col: 'draftYear', dir: 'asc' }))[0]).toBe('a');
    expect(ids(t, sortRows(t, [0, 1, 2, 3], { by: 'col', col: 'draftYear', dir: 'desc' }))[0]).toBe('a');
  });

  it('sorts by a weighted blend of z-scores', () => {
    const t = small();
    const s = blendScores(t, [{ col: 'weight', weight: 1 }, { col: 'speed', weight: 1 }]);
    expect(s[1]!).toBeGreaterThan(s[2]!);
    const order = ids(t, sortRows(t, [0, 1, 2, 3], { by: 'blend', terms: [{ col: 'speed', weight: 1 }], dir: 'desc' }));
    expect(order).toEqual(['d', 'a', 'b', 'c']);
  });
});

describe('players like X', () => {
  it('finds the closest bodies and ratings first, never himself', () => {
    const t = small();
    const m = similarTo(t, 1);
    expect(m[0]!.row).toBe(2);
    expect(m.map((x) => x.row)).not.toContain(1);
    expect(m[0]!.score).toBeGreaterThan(m[m.length - 1]!.score);
    expect(similarTo(t, 1, { samePosition: true }).map((x) => x.row)).toEqual([2]);
    expect(similarTo(t, 0, { k: 1 }).length).toBe(1);
  });

  it('a player with the same numbers scores 100', () => {
    const t = buildTable(smallSource([player('a'), player('b'), player('c', { weightLb: 300 })]));
    expect(similarTo(t, 0)[0]).toMatchObject({ row: 1, score: 100 });
  });

  it('works across a generated league: a lineman\'s lookalikes are linemen', () => {
    const { table: t } = bigLeague();
    const og = t.text.get('pos')!.indexOf('OG');
    const like = similarTo(t, og, { k: 10 }).map((m) => t.text.get('pos')![m.row]);
    expect(like.every((p) => ['OT', 'OG', 'C', 'DT'].includes(p!))).toBe(true);
  });
});
