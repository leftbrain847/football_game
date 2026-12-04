import { describe, expect, it } from 'vitest';
import { erasOf, partsSource, pickSurprise, ruleChanges, rulePage, simVocabulary, SURPRISE_CONFIG, surpriseCandidates, type InsightSource, type PlayerSeasonRow, type SeasonLine } from '../../src/league/insight';
import { emptyDictionary, rollupOf } from '../../src/league/warehouse';
import { baseShape, synthSeason } from './warehouse_fixtures';

const SWEEP = 'pass:slant/short/quick';

/** Synthetic seasons: a family leads 2040–2047, a rule changes in 2045 (points a game +4), T1 wins most titles. */
function league(from = 2036, to = 2050): InsightSource {
  const dict = emptyDictionary(), lines: SeasonLine[] = [], rollups = [];
  for (let y = from; y <= to; y++) {
    const shape = baseShape(2000);
    shape.teams = 8;
    if (y >= 2040 && y <= 2047) { shape.families = { ...shape.families, [SWEEP]: 60 }; shape.bonus = { [SWEEP]: 1 }; }
    const idx = synthSeason(y, dict, shape);
    const line: SeasonLine = { season: y, champion: y % 3 ? 'T1' : 'T2', runnerUp: 'T3', pointsPerGame: 20 + (y >= 2045 ? 4 : 0), records: {}, rules: y >= 2045 ? { sport: { series: { downsPerSeries: 3 } } } : {} };
    lines.push(line);
    rollups.push(rollupOf(idx, dict, { rules: line.rules as never }));
  }
  return partsSource({ id: `synth-${from}`, label: 'Synth', vocabulary: simVocabulary(null), rollups, dictionary: dict, seasonLines: lines });
}

const row = (season: number, id: string, position: string, weight: number, carries: number): PlayerSeasonRow => ({ season, player_id: id, player_name: `P${id}`, position, recent_team: 'T1', games: 12, carries, weight });

describe('surprise me: candidates', () => {
  const src = league();
  const players = [{ season: 2050, rows: [row(2050, 'a', 'RB', 210, 120), row(2050, 'b', 'RB', 214, 150), row(2050, 'c', 'RB', 208, 90), row(2050, 'd', 'RB', 212, 100), row(2050, 'big', 'RB', 262, 80), row(2050, 'few', 'RB', 330, 5)] }];
  const cands = surpriseCandidates(src, players);

  it('every candidate is counted from the record, and leads to a page that exists', () => {
    const kinds = cands.map((c) => c.kind);
    expect(kinds).toEqual(expect.arrayContaining(['reign', 'rule', 'jump', 'titles', 'bigPlay', 'body']));
    const reign = cands.find((c) => c.kind === 'reign')!;
    const era = erasOf(src.rollups(), src.seasonLines()).find((e) => e.kind === 'reign' && e.family === SWEEP)!;
    expect(reign.target).toEqual({ k: 'family', key: SWEEP });
    expect(reign.teaser).toContain(`${era.to - era.from + 1} seasons in a row, ${era.from}–${era.to}`);
    const rule = cands.find((c) => c.kind === 'rule')!;
    const p = rulePage(src.rollups(), src.seasonLines(), 2045)!.rows.find((x) => x.id === 'points')!;
    expect(rule.target).toEqual({ k: 'rule', season: ruleChanges(src.seasonLines())[0]!.season });
    expect(rule.teaser).toContain(`from ${p.before!.toFixed(1)} to ${p.after!.toFixed(1)}`);
    expect(cands.find((c) => c.kind === 'jump')!.target).toEqual({ k: 'season', season: 2045 });
    const titles = src.seasonLines().filter((l) => l.champion === 'T1').length;
    expect(cands.find((c) => c.kind === 'titles')!.teaser).toContain(`won ${titles} titles`);
    const big = src.rollups().map((r) => r.records.biggestEpa!).sort((a, b) => b.epa - a.epa)[0]!;
    expect(cands.find((c) => c.kind === 'bigPlay')!.target).toEqual({ k: 'snap', season: big.season, row: big.row });
    // The heavy back, not the one with too few carries to count.
    const body = cands.find((c) => c.kind === 'body')!;
    expect(body.target).toEqual({ k: 'player', id: 'big' });
    expect(body.teaser).toMatch(/^Pbig, a 262 lb RB, carried 80 times in 2050: \d+ lb heavier/);
    // Most unusual first; ids unique.
    expect(cands.map((c) => c.score)).toEqual([...cands.map((c) => c.score)].sort((a, b) => b - a));
    expect(new Set(cands.map((c) => c.id)).size).toBe(cands.length);
  });

  it('no lore, no player rows: the rest still stand (no plays or bodies made up)', () => {
    const c = surpriseCandidates(src);
    expect(c.some((x) => x.kind === 'body' || x.kind === 'lineage' || x.kind === 'copied')).toBe(false);
    expect(c.length).toBeGreaterThan(3);
  });
});

describe('surprise me: the pick', () => {
  const src = league(), cands = surpriseCandidates(src);
  const pool = Math.min(SURPRISE_CONFIG.pool, cands.length);

  it('taps vary: every candidate in the pool comes up once before any repeats', () => {
    const picks = Array.from({ length: pool }, (_, i) => pickSurprise(cands, src.id, i)!.id);
    expect(new Set(picks).size).toBe(pool);
    expect(pickSurprise(cands, src.id, 1)!.id).not.toBe(pickSurprise(cands, src.id, 0)!.id);
  });

  it('is reproducible: the same league and tap give the same fact', () => {
    for (let i = 0; i < 12; i++) expect(pickSurprise(cands, src.id, i)).toEqual(pickSurprise(surpriseCandidates(league()), src.id, i));
    // Another league key orders them its own way (seeded by the key).
    const orders = ['a', 'b', 'c', 'd'].map((k) => Array.from({ length: pool }, (_, i) => pickSurprise(cands, k, i)!.id).join());
    expect(new Set(orders).size).toBeGreaterThan(1);
  });

  it('an empty or young league has nothing to tell, and says so', () => {
    const empty = partsSource({ id: 'e', label: 'E', vocabulary: simVocabulary(null), rollups: [], dictionary: emptyDictionary(), seasonLines: [] });
    expect(surpriseCandidates(empty)).toEqual([]);
    expect(pickSurprise([], 'e', 0)).toBeNull();
    expect(surpriseCandidates(league(2040, 2040))).toEqual([]);
    // Two seasons: only what two seasons can count (no reign of three).
    const two = surpriseCandidates(league(2040, 2041));
    expect(two.some((c) => c.kind === 'reign')).toBe(false);
    expect(pickSurprise(two, 'x', 0)).not.toBeNull();
  });
});
