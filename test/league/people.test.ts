import { describe, expect, it } from 'vitest';
import { baseBook } from '../../src/league/adapt/program';
import { familyOf } from '../../src/league/adapt/family';
import type { PlayLore } from '../../src/league/adapt/learn';
import type { SeasonRollup } from '../../src/league/warehouse';
import {
  careerOf, eraPeople, innovators, lineageTree, playStories, positionBoard, POSITION_GROUPS, schemeHistory, seasonBook, staffProfile, staffProfiles, storiesOf, subEra,
  type PlayerSeasonRow,
} from '../../src/league/insight';

const book = baseBook();
const pass = book.find((p) => p.kind === 'pass')!;
const lore = (id: string, o: Partial<PlayLore> = {}): PlayLore => ({ program: { ...pass, id, name: id.toUpperCase() }, by: null, born: 2030, died: null, teams: 1, peakTeams: 1, snaps: 100, ...o });

/** A rollup with only what these views read. */
function rollup(season: number, families: Record<string, number>, programTeams: Record<string, string[]> = {}, off: Record<string, [number, number]> = {}): SeasonRollup {
  const total = Object.values(families).reduce((a, b) => a + b, 0);
  return {
    v: 1, season, total: [total, 0, 0, 0],
    cubes: { family: Object.fromEntries(Object.entries(families).map(([k, n]) => [k, [n, 0, 0, 0]])), call: {}, off: Object.fromEntries(Object.entries(off).map(([k, [n, e]]) => [k, [n, e, 0, 0]])), def: {}, body: {}, situation: {}, type: {} },
    familyFirst: {}, programTeams: Object.fromEntries(Object.entries(programTeams).map(([k, ts]) => [k, ts.map((t, i) => [t, i, i, i] as [string, number, number, number])])),
    records: { longest: null, biggestEpa: null }, rules: {},
  } as unknown as SeasonRollup;
}

const row = (season: number, id: string, position: string, o: Partial<PlayerSeasonRow> = {}): PlayerSeasonRow => ({ season, player_id: id, player_name: `P${id}`, position, recent_team: 'a', games: 10, ...o });

describe('people: players', () => {
  it('boards rank a position group by its first column, ties by id', () => {
    const rows = [row(1, '2', 'RB', { rushing_yards: 900 }), row(1, '1', 'RB', { rushing_yards: 900 }), row(1, '3', 'RB', { rushing_yards: 1200 }), row(1, '4', 'QB', { rushing_yards: 2000 }), row(1, '5', 'RB')];
    const b = positionBoard(rows, POSITION_GROUPS.find((g) => g.id === 'RB')!);
    expect(b.rows.map((r) => r.player_id)).toEqual(['3', '1', '2']);
    expect(b.rows[0]!.values[0]).toBe(1200);
  });

  it('whoever kicks is on the kickers’ board, and whoever punts on the punters’', () => {
    const rows = [row(1, 'k', 'K', { fg_made: 20, fg_att: 25 }), row(1, 'q', 'QB', { fg_made: 22, fg_att: 30, passing_yards: 3000 }), row(1, 'p', 'WR', { punts: 40, punt_yards: 1800 } as object)];
    const board = (id: string) => positionBoard(rows, POSITION_GROUPS.find((g) => g.id === id)!).rows.map((r) => [r.player_id, ...r.values]);
    expect(board('K')).toEqual([['q', 22, 30], ['k', 20, 25]]);
    expect(board('P')).toEqual([['p', 1800, 40]]);
    expect(board('QB').map((r) => r[0])).toEqual(['q']);
  });

  it('a career: seasons, ranks, titles, totals, the league leads', () => {
    const s1 = [row(1, 'x', 'WR', { receiving_yards: 800, recent_team: 'a' }), row(1, 'y', 'WR', { receiving_yards: 1000 })];
    const s2 = [row(2, 'x', 'WR', { receiving_yards: 1100, recent_team: 'b' }), row(2, 'y', 'WR', { receiving_yards: 1000 })];
    const c = careerOf([{ season: 2, rows: s2 }, { season: 1, rows: s1 }], 'x', [{ season: 2, champion: 'b', runnerUp: null, pointsPerGame: null, records: {}, rules: {} }])!;
    expect(c.seasons.map((s) => [s.season, s.rank, s.champion])).toEqual([[1, 2, false], [2, 1, true]]);
    expect(c.totals[0]).toBe(1900);
    expect(c.led).toEqual([2]);
    expect(c.best?.season).toBe(2);
    expect(c.teams).toEqual(['a', 'b']);
    expect(careerOf([{ season: 1, rows: s1 }], 'nobody')).toBeNull();
  });
});

describe('people: plays and staffs', () => {
  const L: Record<string, PlayLore> = {
    'base.x': lore('base.x', { born: 2027 }),
    'a.1': lore('a.1', { by: 'a', parent: 'base.x', born: 2030, snaps: 500 }),
    'b.1': lore('b.1', { by: 'b', parent: 'a.1', born: 2032, died: 2036, snaps: 50 }),
    'u.1': lore('u.1', { by: 'c', parent: 'a.1', born: 2033, user: true, snaps: 20 }),
  };
  const rs = [
    rollup(2030, { f: 10 }, { 'p:a.1': ['a'] }),
    rollup(2031, { f: 10 }, { 'p:a.1': ['a', 'b', 'c'] }),
    rollup(2032, { f: 10 }, { 'p:a.1': ['d'], 'p:b.1': ['b', 'a'] }),
  ];

  it('the lineage tree runs from the oldest ancestor down, with copies', () => {
    const st = storiesOf(rs, { adapt: { staffs: {}, lore: L } as never });
    expect(st.get('a.1')!.copies.map((c) => c.team)).toEqual(['b', 'c', 'd']);
    expect(st.get('a.1')!.family).toBe(familyOf(pass));
    const t = lineageTree(st, 'b.1')!;
    expect(t.path).toEqual(['base.x', 'a.1', 'b.1']);
    expect(t.root.play.id).toBe('base.x');
    expect(t.root.children[0]!.children.map((n) => n.play.id)).toEqual(['b.1', 'u.1']);
    expect(t.size).toBe(4);
    expect(t.copies).toBe(4);
    expect(st.get('u.1')!.user).toBe(true);
    expect(lineageTree(st, 'nope')).toBeNull();
  });

  it('a staff: inventions, copies earned, first copies, who it took from, its books', () => {
    const st = storiesOf(rs, { adapt: { staffs: {}, lore: L } as never });
    const a = staffProfile(null, st, 'a'), b = staffProfile(null, st, 'b');
    expect(a.invented.map((p) => p.id)).toEqual(['a.1']);
    expect(a.copiesEarned).toBe(3);
    expect(a.firstCopies.map((x) => x.play.id)).toEqual(['b.1']);
    expect(b.firstCopies.map((x) => x.play.id)).toEqual(['a.1']);
    expect(b.copiedFrom).toEqual([{ team: 'a', plays: 1 }]);
    expect(innovators(staffProfiles(null, st))[0]!.team).toBe('a');
    const bk = seasonBook(rs[2]!, 'a', st);
    expect(bk.map((x) => [x.key, x.origin, x.from])).toEqual([['p:b.1', 'copied', 'b']]);
    expect(seasonBook(rs[1]!, 'c', st)[0]!.origin).toBe('copied');
  });

  it('an era\'s people come from the lore, the copy graph and the EPA', () => {
    const st = playStories(L, []);
    const fam = familyOf(pass);
    const r = [rollup(2030, { [fam]: 10 }, {}, { a: [60, 600], b: [40, -400] }), rollup(2031, { [fam]: 10 }, {}, { a: [50, 0], b: [50, 500] })];
    const p = eraPeople({ from: 2030, to: 2031, family: fam }, r, st, [{ season: 2030, rows: [row(2030, 'q', 'QB', { passing_yards: 3000 })] }, { season: 2031, rows: [row(2031, 'q', 'QB', { passing_yards: 3500 }), row(2031, 'r', 'QB', { passing_yards: 4000 })] }]);
    expect(p.pioneers.map((x) => x.team)).toEqual(['a']);
    expect(p.offenses.map((x) => [x.team, x.epa])).toEqual([['a', 0.055], ['b', 0.011]]);
    expect(p.players.find((x) => x.group.id === 'QB')).toMatchObject({ player_id: 'q', value: 6500, seasons: 2 });
  });

  it('schemes over time from the history', () => {
    expect(schemeHistory([{ year: 2, adapt: { schemes: { cover3: 2 } } }, { year: 1 }, { year: 1.5, adapt: {} }] as never)).toEqual([{ season: 2, counts: { cover3: 2 } }]);
  });
});

describe('people: inside a long era', () => {
  it('names the challenger\'s rise, peak and fall and the leader\'s shifts', () => {
    const shares = [[60, 10], [55, 20], [50, 30], [40, 35], [60, 12], [62, 5]];
    const rs = shares.map(([a, b], i) => rollup(2040 + i, { lead: a!, ch: b!, r1: (100 - a! - b!) / 4, r2: (100 - a! - b!) / 4, r3: (100 - a! - b!) / 4, r4: (100 - a! - b!) / 4 }));
    const s = subEra(rs, { from: 2040, to: 2045, family: 'lead', kind: 'reign' })!;
    expect(s.leader.peak).toEqual({ season: 2045, share: 0.62 });
    expect(s.leader.low).toEqual({ season: 2043, share: 0.4 });
    expect(s.challenger).toMatchObject({ key: 'ch', rise: 2041, peak: { season: 2043, share: 0.35 }, fall: 2044, seasonsSecond: 5 });
    expect(s.shifts.map((x) => x.season)).toEqual([2043, 2044]);
    expect(s.trend).toHaveLength(6);
    expect(s.movers.length).toBeGreaterThan(0);
    expect(subEra(rs.slice(0, 3), { from: 2040, to: 2042, family: 'lead', kind: 'reign' })).toBeNull();
  });
});
