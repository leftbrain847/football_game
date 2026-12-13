/** Film Room alignment (#241 Q8): every player's spot off the ball, from the log alone, and the search by area. */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, digestSeason, finishYear, newDigestState, newWorld, pendingJobs, startYear, stepYear, yearInfo, yearLog, yearWeeks, type YearJob } from '../../src/league';
import { emptyDictionary, unpackSeasonIndex } from '../../src/league/warehouse';
import { alignmentOf, alignmentViaPlay, areaMask, DEFAULT_ALIGNMENT_CONFIG, findSnaps, inArea, type Aligned, type AlignArea, type FilmSource } from '../../src/league/filmroom';
import { isKickRow, PLAY_LOG } from '../../src/league/playlog';
import { SMALL } from './fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 2 }, schedule: { ...SMALL.schedule, gamesPerSeason: 2, byeWindow: { first: 1, last: 2 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const w0 = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
let j: YearJob = startYear(w0, TINY, { log: true });
while (pendingJobs(j).length) j = stepYear(j);
j = finishYear(j);
const log = yearLog(j)!, season = w0.franchise.clock.year;
const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(j), info: yearInfo(j) });
const O = (slot: string, role: string, across: number, off: number): Aligned => ({ slot, role, side: 'off', across, off });
const D = (slot: string, role: string, across: number, off: number): Aligned => ({ slot, role, side: 'def', across, off });
const line = (extra: Aligned[]): Aligned[] => [O('QB', 'QB', 0, 5), ...[-3, -1.5, 0, 1.5, 3].map((x, k) => O(`OL${k}`, 'OL', x, 1)), ...extra];
const area = (id: string): AlignArea => DEFAULT_ALIGNMENT_CONFIG.areas.find((a) => a.id === id)!;
const snaps = log.plays.map((r, i) => i).filter((i) => !isKickRow(log.plays[i]!));

describe('default areas, each true in one hand-built lineup and false in another', () => {
  const cases: [string, Aligned[], Aligned[]][] = [
    ['wr_wide_left', line([O('W', 'WR', -12, 0)]), line([O('W', 'WR', -9.9, 0), O('X', 'WR', 12, 0)])],
    ['wr_wide_right', line([O('W', 'WR', 12, 0)]), line([O('W', 'WR', 9.9, 0), O('X', 'WR', -12, 0)])],
    ['back_deep', line([O('R', 'RB', 0, 6)]), line([O('R', 'RB', 0, 4.9), O('W', 'WR', 0, 8)])],
    ['back_beside_qb', line([O('R', 'RB', 1.5, 4)]), line([O('R', 'RB', 3, 4), O('S', 'RB', 0, 2)])],
    ['te_split_out', line([O('T', 'TE', -10, 0)]), line([O('T', 'TE', -4, 0), O('W', 'WR', -10, 0)])],
    ['trips', line([O('A', 'WR', 8, 0), O('B', 'WR', 12, 0), O('C', 'TE', 5, 0)]), line([O('A', 'WR', 8, 0), O('B', 'WR', 12, 0), O('C', 'WR', -8, 0)])],
    ['box_loaded', [...line([]), ...[-4, -3, -2, -1, 0, 1, 2, 4].map((x, k) => D(`B${k}`, k < 4 ? 'DL' : 'LB', x, -1))], [...line([]), ...[-4, -3, -2, -1, 0, 1, 2].map((x, k) => D(`B${k}`, 'LB', x, -1)), D('B9', 'LB', 8, -1)]],
    ['safety_deep', [...line([]), D('S1', 'S', -8, -12), D('S2', 'S', 8, -10)], [...line([]), D('S1', 'S', -8, -12), D('S2', 'S', 8, -6)]],
  ];
  it('covers every default area', () => expect(cases.map((c) => c[0]).sort()).toEqual(DEFAULT_ALIGNMENT_CONFIG.areas.map((a) => a.id).sort()));
  for (const [id, yes, no] of cases) it(id, () => { expect(inArea(yes, area(id))).toBe(true); expect(inArea(no, area(id))).toBe(false); });
  it('trips and a split tight end count on either side', () => {
    const mirror = (l: Aligned[]): Aligned[] => l.map((p) => ({ ...p, across: -p.across }));
    for (const id of ['trips', 'te_split_out']) {
      const l = cases.find((c) => c[0] === id)![1];
      expect(inArea(l, area(id))).toBe(true);
      expect(inArea(mirror(l), area(id))).toBe(true);
      expect(inArea(mirror(l), { ...area(id), eitherSide: false })).toBe(false);
    }
    expect(inArea(line([O('A', 'WR', -8, 0), O('B', 'WR', -12, 0), O('C', 'RB', -5, 0)]), area('trips'))).toBe(true);
    expect(inArea(line([O('T', 'TE', 10, 0)]), area('te_split_out'))).toBe(true);
    expect(inArea(line([O('A', 'WR', 8, 0), O('B', 'WR', -12, 0), O('C', 'RB', 5, 0)]), area('trips'))).toBe(false);
  });
  it('min <= 0 holds for any lineup, even empty', () => {
    expect(inArea([], { id: 'z', label: 'z', side: 'off', min: 0 })).toBe(true);
    expect(inArea([], { id: 'z', label: 'z', side: 'off', min: 1 })).toBe(false);
  });
});

describe('alignment', () => {
  it('reads all 22 players from the log, offense behind the ball and defense beyond it, and stores nothing', () => {
    expect(PLAY_LOG.schema).toBe(7);
    const l = alignmentOf(log, snaps[0]!)!;
    expect(l).toHaveLength(22);
    expect(l.filter((p) => p.side === 'off')).toHaveLength(11);
    expect(l.find((p) => p.role === 'QB')!.off).toBeGreaterThan(0);
    for (const p of l.filter((x) => x.role === 'OL')) expect(Math.abs(p.across)).toBeLessThan(8);
    expect(l.filter((p) => p.side === 'def').every((p) => p.off < 0.5)).toBe(true);
    expect(alignmentOf(log, snaps[0]!)).toEqual(l);
  });
  it('the formation-only lineup equals the one from a full createPlay, on every snap', () => {
    for (const i of snaps) expect(alignmentOf(log, i)).toEqual(alignmentViaPlay(log, i));
  });
  it('a kick has no lineup', () => {
    const k = log.plays.findIndex((r) => isKickRow(r));
    if (k >= 0) expect(alignmentOf(log, k)).toBeNull();
  });
  it('areas count men by side, role and range', () => {
    const l: Aligned[] = [
      { slot: 'o1', role: 'WR', side: 'off', across: -12, off: 0 }, { slot: 'o2', role: 'RB', side: 'off', across: 0, off: 6 }, { slot: 'd0', role: 'S', side: 'def', across: 0, off: -11 },
    ];
    const a = (o: Partial<AlignArea>): AlignArea => ({ id: 'x', label: 'x', side: 'off', min: 1, ...o });
    expect(inArea(l, a({ roles: ['WR'], across: { max: -10 } }))).toBe(true);
    expect(inArea(l, a({ roles: ['WR'], across: { min: 10 } }))).toBe(false);
    expect(inArea(l, a({ roles: ['RB'], off: { min: 5 } }))).toBe(true);
    expect(inArea(l, a({ roles: ['RB'], off: { min: 7 } }))).toBe(false);
    expect(inArea(l, a({ roles: ['RB', 'WR'], min: 3 }))).toBe(false);
    expect(inArea(l, a({ side: 'def', off: { max: -9 } }))).toBe(true);
  });
  it('findSnaps by area equals a brute force over the rows; an unknown area matches nothing; no rows lists a rebuild', async () => {
    const dict = emptyDictionary();
    unpackSeasonIndex(d.index, dict);
    const src = (rows: boolean): FilmSource => ({
      id: 'w', seasons: () => [season], rollups: () => [d.rollup], dictionary: () => dict,
      index: async () => unpackSeasonIndex(d.index, dict), ...(rows ? { rows: async () => log } : { rows: async () => null }),
    });
    for (const area of DEFAULT_ALIGNMENT_CONFIG.areas) {
      const want = areaMask(log, area).reduce((n, v) => n + v, 0);
      const r = await findSnaps(src(true), { area: area.id, sort: 'newest', limit: 500 });
      expect(r.matched).toBe(want);
      expect(r.hits.every((h) => inArea(alignmentOf(log, h.address.row)!, area))).toBe(true);
    }
    const all = DEFAULT_ALIGNMENT_CONFIG.areas.map((a) => [a.id, areaMask(log, a).reduce((n, v) => n + v, 0)] as const);
    expect(areaMask(log, DEFAULT_ALIGNMENT_CONFIG.areas[0]!)).toBe(areaMask(log, DEFAULT_ALIGNMENT_CONFIG.areas[0]!));
    const rowsAt = (a: AlignArea): number[] => snaps.filter((i) => inArea(alignmentViaPlay(log, i)!, a));
    for (const a of DEFAULT_ALIGNMENT_CONFIG.areas) expect(rowsAt(a).length).toBe(all.find((x) => x[0] === a.id)![1]);
    const any = (await findSnaps(src(true), { area: 'safety_deep', sort: 'newest', limit: 5 })).hits[0]!.address.row;
    const who = alignmentOf(log, any)![0]!.slot;
    expect(who).toBeTruthy();
    const deep = areaMask(log, DEFAULT_ALIGNMENT_CONFIG.areas.find((a) => a.id === 'safety_deep')!).reduce((n, v) => n + v, 0);
    expect(deep).toBeGreaterThan(0);
    expect(deep).toBeLessThan(snaps.length);
    // player AND area: a snap must satisfy both
    const pid = log.players[log.units[log.plays[any]![COL.unitO]!]![0]!]!.id;
    const both = await findSnaps(src(true), { area: 'safety_deep', player: { id: pid }, sort: 'newest', limit: 500 });
    const pOnly = await findSnaps(src(true), { player: { id: pid }, sort: 'newest', limit: 500 });
    const wantBoth = pOnly.hits.filter((h) => areaMask(log, area('safety_deep'))[h.address.row]).length;
    expect(both.matched).toBe(wantBoth);
    expect(both.matched).toBeGreaterThan(0);
    expect(both.matched).toBeLessThanOrEqual(Math.min(pOnly.matched, deep));
    expect((await findSnaps(src(true), { area: 'nope', sort: 'newest' })).matched).toBe(0);
    expect((await findSnaps(src(false), { area: 'trips', sort: 'newest' })).rebuild).toEqual([{ season, why: 'rows' }]);
  });
});
