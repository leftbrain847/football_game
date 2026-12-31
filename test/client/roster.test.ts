import { describe, expect, it } from 'vitest';
import { generateFranchise, unitRatings, type FranchiseState } from '../../src/franchise';
import { buildTable, parseView, PRESETS, runView, sourceFromFranchise, type View } from '../../src/franchise/explore';
import { DEFAULT_LEAGUE_SIM_CONFIG, leagueOf } from '../../src/league';
import { worldKey } from '../../src/league/store/chunks';
import { unpackLines, type PlayerSeason } from '../../src/league/warehouse/lines';
import type { PackedWarehouse } from '../../src/league/playlog';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { playsSink } from '../../src/client/plays/seasons';
import { simSeasons } from '../../src/client/league/sim';
import { flipView, followPositions, sideOf, statColumns, statDefs, statValues, withStats } from '../../src/client/roster/columns';
import { kicksOf, modelFor, rosterSeasons } from '../../src/client/roster/data';
import { careerBoards } from '../../src/client/roster/leaders';
import { ratingRows, sortTeams, statRows } from '../../src/client/roster/team_rows';
import { SMALL } from '../league/fixtures';
import { quickLearn } from '../league/quick_learn';

const view: View = { ...PRESETS[0]!.view, name: 'Ratings' };

describe('Roster: the Stats | Ratings toggle', () => {
  it('swaps the columns and the sort only, and each side remembers its own', () => {
    const filtered: View = { ...view, filters: [{ kind: 'set', col: 'pos', values: ['QB'] }], scope: 'position' };
    const fresh = { ...statColumns(['QB'], 'basic'), name: 'Stats' };
    const a = flipView(filtered, 'stats', {}, fresh);
    expect(sideOf(a.view)).toBe('stats');
    expect(a.view.filters).toEqual(filtered.filters);
    expect(a.view.scope).toBe('position');
    const sorted: View = { ...a.view, sort: { by: 'col', col: 'st_games', dir: 'asc' } };
    const b = flipView(sorted, 'ratings', a.memo, fresh);
    expect(b.view.columns).toEqual(view.columns);
    expect(b.view.sort).toEqual(view.sort);
    expect(flipView(b.view, 'stats', b.memo, fresh).view.sort).toEqual(sorted.sort);
    expect(flipView(b.view, 'ratings', b.memo, fresh).view).toBe(b.view);
  });

  it('columns follow the positions picked, unless they were changed by hand', () => {
    const qb = statColumns(['QB'], 'basic'), wr = statColumns(['WR'], 'basic');
    expect(qb.columns).toContain('st_passing_yards');
    expect(wr.columns).not.toContain('st_passing_yards');
    expect(qb.sort).toEqual({ by: 'col', col: 'st_passing_yards', dir: 'desc' });
    expect(followPositions({ ...view, ...qb }, ['QB'], ['WR'], 'basic').columns).toEqual(wr.columns);
    const mine: View = { ...view, ...qb, columns: ['pos', 'st_games'] };
    expect(followPositions(mine, ['QB'], ['WR'], 'basic').columns).toEqual(['pos', 'st_games']);
    expect(statColumns([], 'basic').columns).toContain('st_score');
    // Kickers and punters show their kicks; beside another position, after its own columns.
    expect(statColumns(['K'], 'basic')).toEqual({ columns: ['pos', 'team', 'st_games', 'st_fg', 'st_fga', 'st_fg_pct', 'st_fg_long', 'st_xp', 'st_xpa'], sort: { by: 'col', col: 'st_fg', dir: 'desc' } });
    expect(statColumns(['P'], 'basic').sort).toMatchObject({ col: 'st_punts' });
    const both = statColumns(['QB', 'K'], 'basic').columns;
    expect(both.indexOf('st_fg')).toBeGreaterThan(both.indexOf('st_passing_yards'));
    // Linemen have no individual stats.
    expect(statColumns(['OT'], 'basic').columns.filter((c) => c.startsWith('st_'))).toEqual(['st_games', 'st_snapPct']);
  });

  it('a preset built on any stat column can be saved and read back', () => {
    const ids = statDefs().map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
    const r = parseView(JSON.stringify({ ...view, columns: ids }));
    expect(r.ok).toBe(true);
  });

  it('without a model every stat is blank', () => {
    const f = generateFranchise(7);
    const t = withStats(buildTable(sourceFromFranchise(f)), null);
    for (const d of statDefs()) expect(t.num.get(d.id)!.every((v) => Number.isNaN(v))).toBe(true);
  });
});

const TINY = quickLearn({ ...SMALL, game: DEFAULT_LEAGUE_SIM_CONFIG.game, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });

describe('Roster over a simmed season', () => {
  it('stats are the grader\'s own numbers, filter and work in formulas, and teams and leaders fill', { timeout: 120_000 }, async () => {
    const st = await openPlaysStore({ backend: memoryChunks(), storage: null, manager: null });
    const f0 = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
    let f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id };
    await simSeasons(f, 1, () => {}, async (x) => { f = x; }, { config: TINY, workers: 0, sink: playsSink(st, worldKey(f0)) }).done;
    const seasons = await rosterSeasons(st, f);
    expect(seasons.list.length).toBe(1);
    const m = await modelFor(st, f, seasons, seasons.list[0]!, true);
    if (!m.ok) throw new Error(m.error);
    expect(await modelFor(st, f, seasons, seasons.list[0]!, true)).toBe(m);

    const table = withStats(buildTable(sourceFromFranchise(f)), m.out);
    const values = statValues(m.out);
    const qb = m.out.players.find((p) => p.group === 'QB')!, row = table.rowOf.get(qb.id)!;
    expect(table.num.get('st_score')![row]).toBe(qb.scores.production);
    expect(table.num.get('st_games')![row]).toBe(m.out.profiles.find((p) => p.id === qb.id)!.log.length);
    const idle = table.ids.find((id) => !values.has(id))!;
    expect(Number.isNaN(table.num.get('st_games')![table.rowOf.get(idle)!])).toBe(true);
    const r = runView(table, {
      ...view, columns: ['ovr', 'st_passing_yards', 'mix'], filters: [{ kind: 'range', col: 'st_passing_yards', min: 1 }],
      formulas: [{ id: 'mix', label: 'Mix', expr: 'st_passing_yards / st_games + ovr' }], sort: { by: 'col', col: 'mix', dir: 'desc' },
    });
    expect(r.formulaErrors).toEqual({});
    expect(r.problems).toEqual([]);
    expect(r.rows.length).toBeGreaterThan(0);

    // Every kicker's season, from the plays: his games too, and a dash for what he never tried.
    const kicked = withStats(buildTable(sourceFromFranchise(f)), m.out, m.kicks), cell = (id: string, c: string): number => kicked.num.get(c)![kicked.rowOf.get(id)!]!;
    const lines = unpackLines((await st.get<Uint8Array>({ world: worldKey(f), kind: 'lines', season: seasons.list[0]! }))!).rows as PlayerSeason[];
    const booted = lines.filter((r) => r.season_type === 'REG' && r.pat_att && kicked.rowOf.has(r.player_id));
    expect(booted.length).toBeGreaterThan(1);
    for (const r of booted) expect([cell(r.player_id, 'st_xp'), cell(r.player_id, 'st_games')]).toEqual([r.pat_made, r.games]);
    expect(Number.isNaN(cell(qb.id, 'st_fg'))).toBe(true);
    // The season still being played is counted from its own plays: the same numbers.
    const rows = (await st.get<PackedWarehouse>({ world: worldKey(f), kind: 'rows', season: seasons.list[0]! }))!;
    const live = await kicksOf(st, f, seasons.list[0]!, rows, true);
    for (const [id, k] of m.kicks) expect({ ...live.get(id) }, id).toMatchObject({ fg_att: k.fg_att, fg_made: k.fg_made, fg_long: k.fg_long, pat_att: k.pat_att, pat_made: k.pat_made, punts: k.punts, punt_yards: k.punt_yards, punt_long: k.punt_long });
    expect(live.size).toBe(m.kicks.size);

    const ratings = ratingRows(f, f.userTeamId!);
    expect(ratings.rows.length).toBe(4);
    const mine = ratings.rows.find((x) => x.mine)!;
    expect(mine.cells[0]!.v).toBe(unitRatings(f, f.userTeamId!).team);
    for (const set of ['basic', 'advanced']) {
      const t = statRows(f, f.userTeamId!, m.out, set);
      expect(t.rows.length).toBe(4);
      expect(t.rows.every((x) => x.cells.length === t.columns.length)).toBe(true);
      const s = sortTeams(t, '', false), i = t.columns.findIndex((c) => c.key === s.key);
      const nums = s.rows.map((x) => x.cells[i]!.v!);
      expect(nums).toEqual([...nums].sort((a, b) => (s.desc ? b - a : a - b)));
    }

    const boards = careerBoards(f);
    const passing = boards.find((b) => b.key === 'py')!;
    const best = Math.max(...Object.values(leagueOf(f)!.careers).map((c) => c.line.py ?? 0));
    expect(passing.leaders[0]!.value).toBe(best);
  });
});
