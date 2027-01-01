import { WHAT_CHANGED_CONFIG, whatChangedCard } from '../../src/league/insight/what_changed';
import { customRuleWords, type CustomRule } from '../../engine/src';
import { describe, expect, it } from 'vitest';
import { coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, playGame, staffsOf } from '../../src/league';
import {
  colourSlots, compare, decadesOf, erasOf, familyDetail, familyPage, fantasyPoints, headlineFacts, leagueLines, memorySource, partsSource,
  playerBoards, ruleChanges, ruleChangeWords, rulePage, seasonInsight, shareStream, simVocabulary, teamDetail, teamPage, thenAndNow, situationWords,
  type InsightSource, type PlayerSeasonRow, type SeasonLine,
} from '../../src/league/insight';
import { emptyDictionary, rollupOf, type SeasonIndex } from '../../src/league/warehouse';
import { SMALL, smallFranchise } from './fixtures';
import { baseShape, synthSeason } from './warehouse_fixtures';

const SWEEP = 'pass:slant/short/quick';

/** 30 synthetic seasons: a family leads 2040–2050, a rule changes in 2045, carriers get heavier. */
function league(): { source: InsightSource; idx: SeasonIndex[]; lines: SeasonLine[] } {
  const dict = emptyDictionary(), idx: SeasonIndex[] = [], lines: SeasonLine[] = [];
  for (let y = 2030; y < 2060; y++) {
    const shape = baseShape(4000);
    shape.teams = 8;
    if (y >= 2040 && y <= 2050) { shape.families = { ...shape.families, [SWEEP]: 60 }; shape.bonus = { [SWEEP]: 1 }; }
    shape.carrierLb = y >= 2052 ? 250 : 220;
    idx.push(synthSeason(y, dict, shape));
    lines.push({ season: y, champion: y % 3 ? 'T1' : 'T2', runnerUp: 'T3', pointsPerGame: 20 + (y >= 2045 ? 4 : 0), records: { T1: { w: 9, l: 3, t: 0, pf: 300, pa: 200 } }, rules: y >= 2045 ? { sport: { series: { downsPerSeries: 3 } } } : {} });
  }
  const rollups = idx.map((x, i) => rollupOf(x, dict, { rules: lines[i]!.rules as never }));
  const source = partsSource({ id: 'synth', label: 'Synth league', vocabulary: simVocabulary(null), rollups, dictionary: dict, seasonLines: lines, index: async (s) => idx.find((x) => x.season === s) ?? null });
  return { source, idx, lines };
}

describe('insight: what a league became', () => {
  const { source, idx, lines } = league();
  const rs = source.rollups();

  it('finds the eras: the reign of the family that led 2040–2050, open years around it, the rule change inside', () => {
    const eras = erasOf(rs, lines);
    const reign = eras.find((e) => e.kind === 'reign' && e.family === SWEEP)!;
    expect(reign).toBeDefined();
    expect([reign.from, reign.to]).toEqual([2040, 2050]);
    expect(reign.label).toBe('Slant · short · quick');
    expect(reign.share!).toBeGreaterThan(0.3);
    expect(reign.rules.map((r) => r.season)).toEqual([2045]);
    expect(eras[0]!.from).toBe(2030);
    expect(eras[eras.length - 1]!.to).toBe(2059);
    // Contiguous, no season told twice.
    eras.slice(1).forEach((e, i) => expect(e.from).toBe(eras[i]!.to + 1));
    expect(reign.slot).toBe(colourSlots(rs, 'family').get(SWEEP));
  });

  it('sums decades from the rollups: snaps add up, the decade titles are counted', () => {
    const ds = decadesOf(rs, lines);
    expect(ds.map((d) => [d.from, d.to])).toEqual([[2030, 2039], [2040, 2049], [2050, 2059]]);
    expect(ds.reduce((a, d) => a + d.snaps, 0)).toBe(rs.reduce((a, r) => a + r.total[0], 0));
    expect(ds[1]!.families[0]!.key).toBe(SWEEP);
    expect(ds[0]!.champions.reduce((a, c) => a + c.titles, 0)).toBe(10);
    expect(ds[1]!.rules.map((r) => r.season)).toEqual([2045]);
    expect(ds[1]!.facts.some((f) => f.kind === 'tookOver' && f.subject === SWEEP)).toBe(true);
  });

  it('then vs now, league lines, streams and headline facts are counted, never invented', () => {
    const ends = thenAndNow(rs, lines)!;
    expect(ends.then).toEqual({ from: 2030, to: 2032 });
    expect(ends.now).toEqual({ from: 2057, to: 2059 });
    const carrier = ends.rows.find((r) => r.id === 'carrier')!;
    expect(carrier.now!).toBeGreaterThan(carrier.then! + 20);
    const ll = leagueLines(rs, lines);
    expect(ll.seasons.length).toBe(30);
    expect(ll.points[0]).toBe(20);
    const st = shareStream(rs, 'family');
    expect(st.series.length).toBe(7);
    st.seasons.forEach((_, i) => expect(st.series.reduce((a, s) => a + s.values[i]!, 0) + st.other[i]!).toBeCloseTo(1, 2));
    const facts = headlineFacts(rs);
    expect(facts.some((f) => f.kind === 'ruleChanged' && f.season === 2045)).toBe(true);
    expect(ruleChanges(lines).map((c) => c.season)).toEqual([2045]);
  });

  it('a house rule reads as it does on the rules screen, never as it is saved; one left switched off is no change', () => {
    const juke = { when: [{ id: 'move', n: 0 }, { id: 'brokenTackle' }], then: { id: 'offensePoints', n: 1 } } as CustomRule, year = (season: number, list: CustomRule[]) => ({ season, rules: list.length ? { customRules: { list } } : {} });
    const cs = ruleChanges([year(2027, []), year(2028, [juke]), year(2029, [juke]), year(2030, [{ ...juke, off: true }]), year(2031, [])]);
    expect(cs.map((c) => [c.season, c.edits])).toEqual([[2028, [{ label: 'House rule', before: 'none', after: customRuleWords(juke) }]], [2030, [{ label: 'House rule', before: customRuleWords(juke), after: 'dropped' }]]]);
    expect(cs.map((c) => ruleChangeWords(c)).join()).not.toMatch(/[{}"]/);
  });

  it('a family page: life, the seasons it led; its detail from the indexes (teams, counters, programs)', () => {
    const p = familyPage(rs, SWEEP);
    expect(p.led).toEqual(Array.from({ length: 11 }, (_, i) => 2040 + i));
    expect(p.life!.peak.season).toBeGreaterThanOrEqual(2040);
    expect(p.epaAll!).toBeGreaterThan(p.leagueEpa!);
    const d = familyDetail(idx, source.dictionary(), SWEEP)!;
    expect(d.teams.map((x) => x.season)).toEqual(p.led);
    expect(d.counters.length).toBe(3);
    expect(d.counters[0]!.epa).toBeLessThanOrEqual(d.weakest[0]!.epa);
    expect(d.programs.reduce((a, x) => a + x.snaps, 0)).toBe(d.byTeam.reduce((a, x) => a + x.snaps, 0));
    expect(familyDetail(idx, source.dictionary(), 'pass:nothing')).toBeNull();
  });

  it('a rule change says its "before" is an average, over which seasons, and how the last of them was', () => {
    const page = rulePage(rs, lines, 2045)!, card = whatChangedCard(rs, lines, { from: 2045, to: 2045 }, simVocabulary(null), { ...WHAT_CHANGED_CONFIG, lines: 99 })!;
    const last = lines.find((l) => l.season === page.before.to)!.pointsPerGame!, pts = page.rows.find((x) => x.id === 'points')!;
    expect(page.before.to).toBeGreaterThan(page.before.from);
    expect(card.lines.find((l) => l.id === 'rule:2045')!.text)
      .toContain(`points a game ${pts.before!.toFixed(1)} before, ${pts.after!.toFixed(1)} after. Before is the average of ${page.before.from}\u2013${page.before.to}; ${page.before.to} alone was ${last.toFixed(1)}.`);
  });

  it('a team page and its identity, a rule page, a season', () => {
    const t = teamPage(rs, lines, 'T1');
    expect(t.titles.length).toBe(20);
    expect(t.seasons[0]!.record).toBe('9–3');
    // The all-time record is summed from the records (the words use an en dash: parsing them back gave NaN–NaN).
    const sum = lines.reduce((a, h) => ({ w: a.w + (h.records['T1']?.w ?? 0), l: a.l + (h.records['T1']?.l ?? 0) }), { w: 0, l: 0 });
    expect({ w: t.allTime.w, l: t.allTime.l }).toEqual(sum);
    expect(t.allTime.w).toBeGreaterThan(0);
    expect(t.seasons.every((s) => s.offEpa !== null)).toBe(true);
    const id = teamDetail(idx, source.dictionary(), 'T1')!;
    expect(id.identity.find((x) => x.season === 2045)!.family).toBe(SWEEP);
    const r = rulePage(rs, lines, 2045)!;
    expect(r.before).toEqual({ from: 2040, to: 2044 });
    expect(r.after).toEqual({ from: 2045, to: 2049 });
    expect(r.rows.find((x) => x.id === 'points')!.after).toBe(24);
    expect(rulePage(rs, lines, 2031)).toBeNull();
    const s = seasonInsight(rs, 2045)!;
    expect(s.families[0]!.key).toBe(SWEEP);
    expect(seasonInsight(rs, 1999)).toBeNull();
  });
});

describe('insight: two leagues or two eras side by side; player boards', () => {
  const ours = league().source;
  /** Another league (other words for its teams), its own seasons. */
  const other = (() => {
    const dict = emptyDictionary(), idx: SeasonIndex[] = [];
    for (let y = 2040; y < 2044; y++) idx.push(synthSeason(y, dict, { rows: 3000, teams: 8, families: { 'run:power': 6, 'run:sweep': 2, 'pass:go/deep/long': 3 }, calls: { 'base|cover3|0': 2, 'base|man|2': 3 }, carrierLb: 240 }));
    const vocab = { ...simVocabulary(null), team: (id: string) => ({ name: `Other ${id}`, abbr: id }) };
    return partsSource({ id: 'other', label: 'Three-down league', vocabulary: vocab, rollups: idx.map((x) => rollupOf(x, dict)), dictionary: dict, seasonLines: idx.map((x) => ({ season: x.season, champion: 'T5', runnerUp: 'T6', pointsPerGame: 22.5, records: {}, rules: {} })) });
  })();

  it('views take the source\'s words and season lines; optional parts stay optional', () => {
    const rs = other.rollups(), lines = other.seasonLines();
    expect(decadesOf(rs, lines, undefined, 3, other.vocabulary)[0]!.families[0]!.label).toBe('Power run');
    expect(teamPage(rs, lines, 'T0', other.vocabulary).name).toBe('Other T0');
    expect(other.rows).toBeUndefined();
    expect(other.almanac).toBeUndefined();
  });

  it('compares two leagues over the same seasons, and two eras of one league', () => {
    const c = compare({ source: other, from: 2040, to: 2043 }, { source: ours, from: 2040, to: 2043 })!;
    expect(c.a.label).toBe('Three-down league');
    expect(c.a.top[0]!.label).toBe('Power run');
    expect(c.b.top[0]!.label).toBe('Slant · short · quick');
    expect(c.rows.map((r) => r.id)).toEqual(['runShare', 'epa', 'yards', 'success', 'points', 'carrier']);
    expect(c.rows.find((r) => r.id === 'points')!.a).toBe(22.5);
    expect(c.rows.find((r) => r.id === 'runShare')!.a!).toBeGreaterThan(c.rows.find((r) => r.id === 'runShare')!.b!);
    expect(c.situations.length).toBeGreaterThan(4);
    const eras = compare({ source: ours, from: 2030, to: 2039 }, { source: ours, from: 2050, to: 2059 })!;
    expect(eras.rows.find((r) => r.id === 'carrier')!.b!).toBeGreaterThan(eras.rows.find((r) => r.id === 'carrier')!.a!);
    expect(situationWords('3|1|2')).toBe('3rd & 4–6');
    expect(compare({ source: other, from: 1990, to: 1991 }, { source: ours, from: 2040, to: 2040 })).toBeNull();
  });

  it('player boards rank the player-season rows; fantasy points from counting stats', () => {
    const rows: PlayerSeasonRow[] = [
      { season: 2045, player_id: 'a', player_name: 'A', position: 'QB', recent_team: 'T1', games: 17, passing_yards: 4500, passing_tds: 35, interceptions: 10 },
      { season: 2045, player_id: 'b', player_name: 'B', position: 'RB', recent_team: 'T2', games: 12, rushing_yards: 1300, rushing_tds: 12, receptions: 40, receiving_yards: 300, weight: 245 },
      { season: 2045, player_id: 'c', player_name: 'C', position: 'WR', recent_team: 'T2', games: 16, receptions: 100, receiving_yards: 1400, receiving_tds: 9 },
    ];
    const b = playerBoards(rows);
    expect(b.find((x) => x.stat.id === 'passing_yards')!.rows.map((r) => r.player_id)).toEqual(['a']);
    expect(b.find((x) => x.stat.id === 'receiving_yards')!.rows.map((r) => r.player_id)).toEqual(['c', 'b']);
    expect(b.some((x) => x.stat.id === 'fantasy_points_ppr')).toBe(false);
    expect(fantasyPoints(rows[1]!)).toBe(1300 / 10 + 72 + 30 + 40);
  });
});

describe('insight: a real simmed league through memorySource', () => {
  it('builds its rollups from the play log; the views run on them', () => {
    const w = newWorld(smallFranchise(2031), { adaptive: true }), s = newSeason(w.franchise, SMALL);
    const log = mergeWarehouses(nextWeekGames(s).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season: s.year, week: 0 } }).log!));
    const src = memorySource({ almanac: null, logs: [log] });
    expect(src.seasons()).toEqual([s.year]);

    const r = src.rollups()[0]!;
    expect(r.total[0]).toBeGreaterThan(50);
    expect(erasOf(src.rollups(), src.seasonLines())).toHaveLength(1);
    expect(seasonInsight(src.rollups(), s.year)!.families.length).toBeGreaterThan(0);
  });
});
