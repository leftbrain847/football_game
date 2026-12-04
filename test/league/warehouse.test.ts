import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, KICK_KIND, PLAY_KINDS, DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, outcomeOf, playGame, staffsOf, succeeded, type Warehouse } from '../../src/league';
import {
  DEFAULT_INDEX_CONFIG, INDEX_COLUMNS, answer, buildSeasonIndex, copyGraph, cubeFor, emptyDictionary, familyLifecycles, flagsOf, keepRows,
  medianCarrierLb, packRollup, packSeasonIndex, playTypeOf, programName, query, queryRollups, rollupOf, star, unpackRollup, unpackSeasonIndex,
  unstar, whatChanged, type Dictionary, type Query, type SeasonIndex, type SeasonRollup,
} from '../../src/league/warehouse';
import { ByteReader, ByteWriter, readColumn, writeColumn } from '../../src/league/warehouse/bits';
import { SMALL, smallFranchise } from './fixtures';
import { baseShape, rng, synthSeason, type SynthShape } from './warehouse_fixtures';

/** A real season's worth of play log (small league, short quarters): one week of games per season tag. */
function realSeason(season: number, seed = 2031): Warehouse {
  const w = newWorld(smallFranchise(seed), { adaptive: true });
  const s = newSeason(w.franchise, SMALL);
  const logs = nextWeekGames(s).map((g) => {
    const st = staffsOf(coachingOf(w), g.home, g.away, s.tape);
    return playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year + season, g.id), { config: SMALL.game, staffs: st, ep: coachingOf(w)!.ep, log: { season, week: 3 } }).log!;
  });
  return mergeWarehouses(logs);
}

const bucket = (v: number, edges: readonly number[]): number => edges.filter((e) => v >= e).length;

/** Brute force over the full rows: group by (family name, offense team name), scrimmage only, optional filter. */
function bruteForce(wh: Warehouse, keep: (r: number[], w: Warehouse) => boolean): Map<string, [number, number, number, number]> {
  const out = new Map<string, [number, number, number, number]>();
  for (const r of wh.plays) {
    if (r[COL.kind] !== 0 || !keep(r, wh)) continue;
    const g = wh.games[r[COL.game]!]!, team = r[COL.offense] === 0 ? g.home : g.away, k = `${wh.families[r[COL.family]!]}|${team}`;
    const l = out.get(k) ?? [0, 0, 0, 0];
    const y = r[COL.yards]! / 100;
    l[0]++; l[1] += r[COL.epa]!; l[2] += Math.max(-128, Math.min(127, Math.round(y)));
    l[3] += succeeded(r[COL.down]!, r[COL.distance]!, y, outcomeOf(r[COL.outcome]!), DEFAULT_INDEX_CONFIG.success) ? 1 : 0;
    out.set(k, l);
  }
  return out;
}

const names = (idx: SeasonIndex, d: Dictionary): string[][] => INDEX_COLUMNS.map((c) => Array.from(idx.cols[c.id], (v) => ('dict' in c ? d[c.dict][v]! : String(v))));

describe('warehouse: season index from the real play log', () => {
  const wh = realSeason(1), wh2 = realSeason(2, 2032);

  it('one index row per play, in order; deterministic bytes', () => {
    const d1 = emptyDictionary(), d2 = emptyDictionary();
    const a = buildSeasonIndex(wh, d1), b = buildSeasonIndex(wh, d2);
    expect(a.rows).toBe(wh.plays.length);
    expect(a.season).toBe(1);
    expect(packSeasonIndex(a, d1)).toEqual(packSeasonIndex(b, d2));
    // Each row matches its full row.
    wh.plays.forEach((r, i) => {
      const kick = r[COL.kind]! >= KICK_KIND;
      expect(d1.families[a.cols.family[i]!]).toBe(kick ? `kick:${PLAY_KINDS[r[COL.kind]!]}` : wh.families[r[COL.family]!]);
      if (!kick) expect(d1.programs[a.cols.program[i]!]).toBe(programName(wh.programs[r[COL.program]!]!));
      expect(a.cols.down[i]).toBe(r[COL.kind] === 0 ? r[COL.down] : 0);
      expect(a.cols.zone[i]).toBe(bucket(r[COL.yardsToGoal]!, DEFAULT_INDEX_CONFIG.zoneEdges));
      expect(a.cols.epa[i]).toBe(r[COL.epa]);
      expect(a.cols.type[i]).toBe(kick ? 3 : playTypeOf(wh.families[r[COL.family]!]!));
    });
  });

  it('packs small and round-trips into any dictionary (names, not ids, are what carry over)', () => {
    const d = emptyDictionary();
    const a = buildSeasonIndex(wh, d), sizes = { names: 0, columns: 0 }, bytes = packSeasonIndex(a, d, sizes);
    expect(sizes.names + sizes.columns).toBe(bytes.length);
    // The columns: ≤ 12 B a row (the names are per season, a few KB however many rows).
    expect(sizes.columns / a.rows).toBeLessThanOrEqual(12);
    // A host dictionary that already knows other seasons (different ids).
    const host = emptyDictionary();
    buildSeasonIndex(wh2, host);
    const back = unpackSeasonIndex(bytes, host);
    expect(back.rows).toBe(a.rows);
    expect(names(back, host)).toEqual(names(a, d));
  });

  it('query matches a brute-force scan of the full rows', () => {
    const d = emptyDictionary(), idx = [buildSeasonIndex(wh, d), buildSeasonIndex(wh2, d)];
    const check = (q: Query, keep: (r: number[], w: Warehouse) => boolean): void => {
      const res = query(idx, { ...q, groupBy: ['family', 'off'], measures: ['snaps', 'epa', 'yards', 'successes'] });
      const got = new Map(res.rows.map((r) => [`${d.families[r.key[0]!]}|${d.teams[r.key[1]!]}`, [r.values[0]!, Math.round(r.values[1]! * 100), r.values[2]!, r.values[3]!]]));
      const want = new Map([...bruteForce(wh, keep)].map(([k, v]) => [k, v] as const));
      for (const [k, v] of bruteForce(wh2, keep)) { const l = want.get(k) ?? [0, 0, 0, 0]; want.set(k, [l[0] + v[0], l[1] + v[1], l[2] + v[2], l[3] + v[3]]); }
      expect(got).toEqual(want);
    };
    check({}, () => true);
    check({ filters: [{ col: 'down', in: [3] }] }, (r) => r[COL.down] === 3);
    check({ filters: [{ col: 'zone', max: 1 }, { col: 'dist', min: 2 }] }, (r) => bucket(r[COL.yardsToGoal]!, DEFAULT_INDEX_CONFIG.zoneEdges) <= 1 && bucket(r[COL.distance]!, DEFAULT_INDEX_CONFIG.distanceEdges) >= 2);
    const callId = idx[0]!.cols.call[0]!;
    check({ filters: [{ col: 'call', in: [callId] }] }, (r, w) => w.calls[r[COL.call]!] === d.calls[callId]);
  });

  it('cube answers equal scan answers', () => {
    const d = emptyDictionary(), idx = [buildSeasonIndex(wh, d), buildSeasonIndex(wh2, d)];
    const rolls = idx.map((x) => rollupOf(x, d));
    const qs: Query[] = [
      { groupBy: ['season', 'family'] }, { groupBy: ['call'], measures: ['snaps', 'epa', 'yardsPerPlay', 'successRate', 'share'] },
      { groupBy: ['season', 'body'] }, { groupBy: ['down', 'zone'], filters: [{ col: 'dist', in: [0, 1] }] }, { groupBy: ['type'] },
      { groupBy: ['season', 'off'], filters: [{ col: 'season', in: [2] }] },
    ];
    for (const q of qs) {
      expect(cubeFor(q)).not.toBeNull();
      const a = query(idx, q), b = queryRollups(rolls, d, q);
      expect(b.rows).toEqual(a.rows);
      expect(answer(q, { indexes: idx, rollups: rolls, dict: d }).via).toBe(b.via);
    }
    expect(cubeFor({ groupBy: ['family', 'off'] })).toBeNull();
    expect(answer({ groupBy: ['family', 'off'] }, { indexes: idx, rollups: rolls, dict: d }).via).toBe('scan');
  });

  it('rollups: totals match the index, round-trip, and are deterministic', () => {
    const d = emptyDictionary(), x = buildSeasonIndex(wh, d), r = rollupOf(x, d, { rules: { sport: { downs: 3 } } as never });
    const all = query([x], { measures: ['snaps', 'epa'] }).rows[0]!.values;
    expect(r.total[0]).toBe(all[0]);
    expect(r.total[1] / 100).toBeCloseTo(all[1]!, 6);
    expect(unpackRollup(packRollup(r))).toEqual(r);
    const d3 = emptyDictionary();
    expect(packRollup(rollupOf(buildSeasonIndex(wh, d3), d3, { rules: { sport: { downs: 3 } } as never }))).toEqual(packRollup(r));
    expect(medianCarrierLb(r)).toBeGreaterThan(150);
    console.log(`rollup: ${packRollup(r).length} B for ${r.total[0]} snaps`);
  });
});

describe('warehouse: bit-packed columns', () => {
  it('round-trip any integers, sorted or not, signed or not', () => {
    const r = rng(5);
    const cases: number[][] = [[], [7], Array.from({ length: 999 }, (_, i) => Math.floor(i / 9)), Array.from({ length: 500 }, () => Math.floor(r() * 4294967295)), Array.from({ length: 300 }, () => Math.floor(r() * 600) - 300)];
    for (const c of cases) {
      const w = new ByteWriter();
      writeColumn(w, c);
      const into = new Float64Array(c.length) as unknown as Int32Array;
      readColumn(new ByteReader(w.done()), into);
      expect(Array.from(into)).toEqual(c);
    }
  });
});

describe('warehouse: influences and what changed', () => {
  /** 100 seasons; `pass:seam` appears in 80 (rare and poor), sweeps 83–90, then fades; rules change in 83; carriers grow from 60. */
  function scenario(): { rolls: SeasonRollup[]; dict: Dictionary } {
    const dict = emptyDictionary(), rolls: SeasonRollup[] = [];
    for (let s = 1; s <= 100; s++) {
      const shape: SynthShape = { ...baseShape(4000), carrierLb: s < 60 ? 210 : 240 };
      shape.families = { ...shape.families };
      if (s >= 80 && s < 83) { shape.families['pass:seam'] = 1; shape.bonus = { 'pass:seam': -0.5 }; }
      if (s >= 83 && s <= 90) { shape.families['pass:seam'] = 100; shape.bonus = { 'pass:seam': 1.5 }; }
      if (s > 90) shape.families['pass:seam'] = 3;
      const idx = synthSeason(s, dict, shape);
      rolls.push(rollupOf(idx, dict, { rules: s >= 83 ? ({ sport: { downs: 3 } } as never) : {} }));
    }
    return { rolls, dict };
  }
  const { rolls } = scenario();

  it('finds the year-83 sweep, its first snap, its fade and the rule era, as facts with evidence', () => {
    const facts = whatChanged(rolls, { from: 75, to: 95 });
    const took = facts.find((f) => f.influence === 'family' && f.kind === 'tookOver')!;
    expect(took.season).toBe(83);
    expect(took.subject).toBe('pass:seam');
    expect(took.evidence.seasons).toBe(8);
    expect(Number(took.evidence.share)).toBeGreaterThanOrEqual(0.2);
    expect(took.pointer!.season).toBe(83);
    const first = facts.find((f) => f.kind === 'firstAppeared' && f.subject === 'pass:seam')!;
    expect(first.season).toBe(80);
    expect(first.pointer!.row).toBe(rolls[79]!.familyFirst['pass:seam']!.row);
    expect(facts.find((f) => f.kind === 'faded' && f.subject === 'pass:seam')!.season).toBe(91);
    const rule = facts.find((f) => f.kind === 'ruleChanged')!;
    expect([rule.season, rule.subject, rule.evidence.before, rule.evidence.after]).toEqual([83, 'sport.downs', 'standard', '3']);
    // Nothing outside the window; nothing told twice.
    expect(facts.every((f) => f.season >= 75 && f.season <= 95)).toBe(true);
    expect(new Set(facts.map((f) => `${f.influence}|${f.kind}|${f.subject}|${f.season}`)).size).toBe(facts.length);
    for (const f of facts) expect(f.text).toContain(String(f.season));
  });

  it('body shift and run/pass mix are measured, not guessed', () => {
    const body = whatChanged(rolls, { from: 1, to: 100 }).filter((f) => f.influence === 'body');
    expect(Number(body.find((f) => f.season === 60)!.evidence.change)).toBeGreaterThanOrEqual(20);
    for (const f of body) expect(Math.abs(Number(f.evidence.change))).toBeGreaterThanOrEqual(10);
    // The sweep (a pass family) moves the run share by more than 10 points.
    const mix = whatChanged(rolls, { from: 1, to: 100 }).filter((f) => f.influence === 'mix');
    expect(mix.some((f) => f.season === 83 && Number(f.evidence.change) < 0)).toBe(true);
  });

  it('is deterministic and a quiet league has nothing to tell', () => {
    expect(JSON.stringify(whatChanged(rolls, { from: 1, to: 100 }))).toBe(JSON.stringify(whatChanged(scenario().rolls, { from: 1, to: 100 })));
    const d = emptyDictionary(), quiet = Array.from({ length: 30 }, (_, i) => rollupOf(synthSeason(i + 1, d, baseShape(3000)), d));
    expect(whatChanged(quiet, { from: 1, to: 30 })).toEqual([]);
  });

  it('lifecycles, copy graph and flags', () => {
    const lc = familyLifecycles(rolls).find((l) => l.family === 'pass:seam')!;
    expect(lc.first.season).toBe(80);
    expect(lc.peak.season).toBeGreaterThanOrEqual(83);
    expect(lc.peak.season).toBeLessThanOrEqual(90);
    expect(lc.declined).toBe(91);
    const spread = copyGraph(rolls).find((p) => p.program === 'p:pass:seam#0')!;
    expect(spread.first.season).toBe(80);
    expect(spread.adopters.every((a) => a.season > 80 || (a.season === 80 && a.row > spread.first.row))).toBe(true);
    const flags = flagsOf(rolls);
    expect(flags.filter((f) => f.kind === 'firstFamily' && f.subject === 'pass:seam').map((f) => f.season)).toEqual([80]);
    expect(flags.filter((f) => f.kind === 'longestPlay').length).toBe(100);
    const starred = star(flags, { season: 83, row: 12, note: 'the first one' });
    expect(star(starred, { season: 83, row: 12 }).length).toBe(starred.length);
    expect(unstar(starred, { season: 83, row: 12 })).toEqual(flags);
    expect(keepRows(starred).length).toBeLessThanOrEqual(starred.length);
  });
});

/** The scale run: 600 seasons × 36k rows (~21.6M). `BENCH=1 npx vitest run test/league/warehouse.test.ts`. */
describe.runIf(process.env.BENCH)('warehouse: 600-season benchmark', () => {
  it('real sizes: one full week of a 32-team adaptive league', { timeout: 600_000 }, () => {
    const w = newWorld(generateFranchise(4242), { adaptive: true });
    const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
    const wh = mergeWarehouses(nextWeekGames(s).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), {
      config: DEFAULT_LEAGUE_SIM_CONFIG.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season: 1, week: 1 },
    }).log!));
    const d = emptyDictionary(), x = buildSeasonIndex(wh, d), sizes = { names: 0, columns: 0 }, b = packSeasonIndex(x, d, sizes);
    const r = packRollup(rollupOf(x, d));
    console.log(`real week: ${x.rows} rows in ${wh.games.length} games; columns ${(sizes.columns / x.rows).toFixed(2)} B/row, names ${sizes.names} B (${d.programs.length} programs, ${d.families.length} families, ${d.calls.length} calls); ${b.length} B in all; rollup ${r.length} B`);
  });

  it('cross-season aggregation in real time', { timeout: 600_000 }, () => {
    const dict = emptyDictionary(), idx: SeasonIndex[] = [], rolls: SeasonRollup[] = [];
    let bytes = 0, rollBytes = 0;
    for (let s = 1; s <= 600; s++) {
      const x = synthSeason(s, dict, baseShape(36000));
      idx.push(x);
      if (s <= 20) bytes += packSeasonIndex(x, dict).length;
      const r = rollupOf(x, dict);
      rolls.push(r);
      rollBytes += packRollup(r).length;
    }
    const rows = idx.reduce((a, x) => a + x.rows, 0);
    const time = (label: string, f: () => unknown): number => {
      f();
      const t = performance.now();
      for (let k = 0; k < 3; k++) f();
      const ms = (performance.now() - t) / 3;
      console.log(`${label}: ${ms.toFixed(1)} ms`);
      return ms;
    };
    console.log(`rows ${rows}; synthetic index ${(bytes / (20 * 36000)).toFixed(2)} B/row; rollups ${Math.round(rollBytes / 600 / 1024)} KB/season, ${Math.round(rollBytes / 1048576)} MB for 600`);
    const fam = dict.families.indexOf('pass:p20');
    time('scan: family share by season (600 seasons)', () => query(idx, { groupBy: ['season', 'family'] }));
    time('scan: one family on 3rd down by team and season', () => query(idx, { groupBy: ['season', 'off'], filters: [{ col: 'family', in: [fam] }, { col: 'down', in: [3] }] }));
    time('scan: EPA by body bin × play type, last 50 seasons', () => query(idx, { seasons: { from: 551, to: 600 }, groupBy: ['body', 'type'] }));
    time('cube: family share by season (600 seasons)', () => queryRollups(rolls, dict, { groupBy: ['season', 'family'] }));
    time('cube: carriers by body bin and season', () => queryRollups(rolls, dict, { groupBy: ['season', 'body'] }));
    time('whatChanged over 600 seasons', () => whatChanged(rolls, { from: 1, to: 600 }));
  });
});
