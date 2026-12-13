/** Film Room packages (#241 Q10): looks grouped (mirrors, a yard of give), named, with a birth, an inventor and the copiers. */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { digestSeason, finishYear, newDigestState, newWorld, pendingJobs, startYear, stepYear, yearInfo, yearLog, yearWeeks, type YearJob } from '../../src/league';
import { emptyDictionary, unpackSeasonIndex } from '../../src/league/warehouse';
import {
  addSeason, addSightings, alignmentOf, copiersOf, DEFAULT_PACKAGE_CONFIG, findSnaps, isEstablished, listPackages, lookOf, nameOf, newPackageBook, packageIdOf, packageMask, rowLooks, sightingsOf,
  type Aligned, type FilmSource, type PackageDate, type Sighting,
} from '../../src/league/filmroom';
import { isKickRow, PLAY_LOG } from '../../src/league/playlog';
import { SMALL } from './fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 2 }, schedule: { ...SMALL.schedule, gamesPerSeason: 2, byeWindow: { first: 1, last: 2 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const w0 = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
let j: YearJob = startYear(w0, TINY, { log: true });
while (pendingJobs(j).length) j = stepYear(j);
j = finishYear(j);
const log = yearLog(j)!, season = w0.franchise.clock.year;
const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(j), info: yearInfo(j) });
const snaps = log.plays.map((_, i) => i).filter((i) => !isKickRow(log.plays[i]!));

const O = (slot: string, role: string, across: number, off: number): Aligned => ({ slot, role, side: 'off', across, off });
const D = (slot: string, across: number, off: number): Aligned => ({ slot, role: 'DEF', side: 'def', across, off });
/** Cell centres (a 2-yard grid), so a jitter of under a yard stays in the cell. */
const base = (extra: Aligned[]): Aligned[] => [O('o0', 'QB', 0, 6), ...[-4, -2, 0, 2, 4].map((x, k) => O(`l${k}`, 'OL', x, 2)), ...extra];
const trips = base([O('a', 'WR', 12, 0), O('b', 'WR', 16, 0), O('c', 'WR', 20, 2), O('d', 'WR', -14, 0), O('e', 'RB', 0, 6)]);
const doubles = base([O('a', 'WR', 12, 0), O('b', 'WR', 20, 2), O('c', 'WR', -14, 0), O('d', 'WR', -20, 2), O('e', 'RB', 0, 6)]);
const mirror = (l: Aligned[]): Aligned[] => l.map((p) => ({ ...p, across: -p.across }));
const jitter = (l: Aligned[], amount: number): Aligned[] => l.map((p, k) => ({ ...p, across: p.across + (k % 2 ? amount : -amount), off: p.off + (k % 3 ? -amount : amount) }));
const look = (l: Aligned[], side: 'off' | 'def' = 'off') => lookOf(l, side)!;
const at = (season: number, week: number, game = 0, n = 0): PackageDate => ({ season, week, game, n });

describe('one look', () => {
  it('a lineup and its mirror are one package', () => {
    expect(look(mirror(trips)).id).toBe(look(trips).id);
    expect(look(mirror(trips)).key).toBe(look(trips).key);
    const def = [D('d0', -6, -1), D('d1', -2, -1), D('d2', 3, -1), D('d3', 8, -4), D('d4', -9, -12)];
    expect(look(mirror(def), 'def').id).toBe(look(def, 'def').id);
  });
  it('a man a yard off (from the cell centres) is the same package', () => {
    for (const amount of [0.4, 0.9, 1]) {
      // 1 yard is the cell edge for a 2-yard grid; 0.99 stays in. Off the centres the edge is where it splits (documented).
      const a = amount === 1 ? 0.99 : amount;
      expect(look(jitter(trips, a)).id).toBe(look(trips).id);
      expect(look(mirror(jitter(trips, a))).id).toBe(look(trips).id);
    }
  });
  it('a different formation is another package, and the sides never share one', () => {
    expect(look(doubles).id).not.toBe(look(trips).id);
    expect(look(jitter(trips, 2.5)).id).not.toBe(look(trips).id);
    expect(look(base([])).id).not.toBe(look(trips).id);
    expect(look(trips.map((p) => ({ ...p, side: 'def' as const })), 'def').id).not.toBe(look(trips).id);
    expect(lookOf(trips, 'def')).toBeNull();
  });
  it('the id comes from the key and is stable', () => {
    expect(look(trips).id).toBe(packageIdOf('off', look(trips).key));
    expect(look(trips).id).toMatch(/^off-[0-9a-z]+$/);
  });
  it('names come from the look, the same for mirrors, and read as the formation', () => {
    expect(nameOf(look(trips))).toBe(nameOf(look(mirror(trips))));
    expect(nameOf(look(trips))).toBe(nameOf(look(trips)));
    expect(nameOf(look(trips))).toMatch(/^Trips Single Back /);
    expect(nameOf(look(doubles))).toMatch(/^Doubles Single Back /);
    expect(nameOf(look(base([O('e', 'RB', 0, 6)])))).toMatch(/^Tight Single Back /);
    const def = [-8, -4, 0, 4, 8].map((x, k) => D(`f${k}`, x, -1)).concat([-6, 0, 6].map((x, k) => D(`m${k}`, x, -5)), [-14, 0, 14].map((x, k) => D(`s${k}`, x, -12)));
    expect(nameOf(look(def, 'def'))).toMatch(/^5-3-3 Deep 3 /);
    const two = [-6, -2, 2, 6].map((x, k) => D(`f${k}`, x, -1)).concat([-8, -4, 0, 4, 8].map((x, k) => D(`m${k}`, x, -6)), [-10, 10].map((x, k) => D(`s${k}`, x, -12)));
    expect(nameOf(look(two, 'def'))).toMatch(/^4-5-2 Two-high /);
  });
});

describe('the book: birth, inventor, who copied', () => {
  const l1 = look(trips), l2 = look(doubles);
  const s = (look_: typeof l1, team: string, a: PackageDate): Sighting => ({ look: look_, team, at: a });
  const season1: Sighting[] = [s(l1, 'Bears', at(1, 2, 5, 1)), s(l1, 'Hawks', at(1, 3, 6, 2)), s(l1, 'Bears', at(1, 3, 6, 3)), s(l2, 'Hawks', at(1, 1, 0, 1)), s(l1, 'Wolves', at(1, 3, 7, 1))];
  const season2: Sighting[] = [s(l1, 'Hawks', at(2, 1, 0, 4)), s(l1, 'Lions', at(2, 1, 0, 5)), s(l2, 'Lions', at(2, 0, 0, 1))];
  it('the earliest user is the inventor, later users copy in order, ties in a week go by the log', () => {
    const b = newPackageBook();
    addSightings(b, 1, season1);
    addSightings(b, 2, season2);
    const r = b.records[l1.id]!;
    expect(r.inventor).toBe('Bears');
    expect(r.birth).toEqual(at(1, 2, 5, 1));
    expect(r.users.map((u) => u.team)).toEqual(['Bears', 'Hawks', 'Wolves', 'Lions']);
    expect(copiersOf(r).map((u) => u.team)).toEqual(['Hawks', 'Wolves', 'Lions']);
    expect(r.users[1]!.first).toEqual(at(1, 3, 6, 2));
    expect(r.users.map((u) => u.snaps)).toEqual([2, 2, 1, 1]);
    expect(r.snaps).toBe(6);
    expect(r.bySeason).toEqual({ 1: 4, 2: 2 });
    expect(b.records[l2.id]!.inventor).toBe('Hawks');
    expect(listPackages(b).map((x) => x.id)).toEqual([l2.id, l1.id]);
    expect(b.seasons).toEqual([1, 2]);
  });
  it('the order seasons and snaps come in changes nothing', () => {
    const a = newPackageBook(), c = newPackageBook();
    addSightings(a, 1, season1); addSightings(a, 2, season2);
    addSightings(c, 2, [...season2].reverse()); addSightings(c, 1, [...season1].reverse());
    expect(JSON.parse(JSON.stringify(c))).toEqual(JSON.parse(JSON.stringify(a)));
  });
  it('a season goes in once, and a package is established by its snaps in a season', () => {
    const b = newPackageBook();
    addSightings(b, 1, season1);
    expect(() => addSightings(b, 1, season1)).toThrow(/already/);
    const r = b.records[l1.id]!;
    expect(isEstablished(r, 1, { ...DEFAULT_PACKAGE_CONFIG, minSnaps: 4 })).toBe(true);
    expect(isEstablished(r, 1)).toBe(false);
    expect(isEstablished(r, 9, { ...DEFAULT_PACKAGE_CONFIG, minSnaps: 0 })).toBe(true);
  });
  it('is plain data', () => {
    const b = newPackageBook();
    addSightings(b, 1, season1);
    expect(JSON.parse(JSON.stringify(b))).toEqual(b);
  });
});

describe('a real season', () => {
  it('every scrimmage snap has an offense and a defense look; nothing in the log moved', () => {
    expect(PLAY_LOG.schema).toBe(7);
    const { off, def } = rowLooks(log);
    for (const i of snaps) { expect(off[i]).toBeTruthy(); expect(def[i]).toBeTruthy(); expect(off[i]!.side).toBe('off'); expect(def[i]!.side).toBe('def'); }
    for (let i = 0; i < log.plays.length; i++) if (isKickRow(log.plays[i]!)) { expect(off[i]).toBeNull(); expect(def[i]).toBeNull(); }
    expect(rowLooks(log)).toBe(rowLooks(log));
  });
  it('the book counts every snap once per side, deterministically, with the inventor the earliest user', () => {
    const b = newPackageBook();
    addSeason(b, season, log);
    const recs = listPackages(b);
    expect(recs.filter((r) => r.side === 'off').reduce((n, r) => n + r.snaps, 0)).toBe(snaps.length);
    expect(recs.filter((r) => r.side === 'def').reduce((n, r) => n + r.snaps, 0)).toBe(snaps.length);
    expect(recs.length).toBeGreaterThan(1);
    for (const r of recs) {
      expect(r.users[0]!.team).toBe(r.inventor);
      expect(r.users.reduce((n, u) => n + u.snaps, 0)).toBe(r.snaps);
      expect(r.birth).toEqual(r.users[0]!.first);
      expect(r.birth.season).toBe(season);
      expect(r.name).toBe(nameOf(lookOf(alignmentOf(log, snaps.find((i) => rowLooks(log).off[i]?.id === r.id || rowLooks(log).def[i]?.id === r.id)!)!, r.side)!));
    }
    // The same rows give the same book, and a look lined up mirrored in the log is the same record.
    const again = newPackageBook();
    addSeason(again, season, log);
    expect(again).toEqual(b);
    const ids = new Set(recs.map((r) => r.id));
    expect(ids.size).toBe(recs.length);
    expect(sightingsOf(log).length).toBe(snaps.length * 2);
  });
  it('findSnaps by package equals the mask; an unknown package matches nothing; no rows lists a rebuild', async () => {
    const dict = emptyDictionary();
    unpackSeasonIndex(d.index, dict);
    const src = (rows: boolean): FilmSource => ({
      id: 'w', seasons: () => [season], rollups: () => [d.rollup], dictionary: () => dict,
      index: async () => unpackSeasonIndex(d.index, dict), rows: async () => (rows ? log : null),
    });
    const b = newPackageBook();
    addSeason(b, season, log);
    for (const r of listPackages(b).slice(0, 6)) {
      const want = packageMask(log, r.id).reduce((n, v) => n + v, 0);
      expect(want).toBeGreaterThan(0);
      const got = await findSnaps(src(true), { package: r.id, sort: 'newest', limit: 500 });
      expect(got.matched).toBe(want);
      for (const h of got.hits) { const x = rowLooks(log); expect(x.off[h.address.row]?.id === r.id || x.def[h.address.row]?.id === r.id).toBe(true); }
      // Snaps where this offense package was run equal that record's count.
      if (r.side === 'off') expect(want).toBe(r.snaps);
    }
    expect((await findSnaps(src(true), { package: 'off-nope', sort: 'newest' })).matched).toBe(0);
    const some = listPackages(b)[0]!;
    expect((await findSnaps(src(false), { package: some.id, sort: 'newest' })).rebuild).toEqual([{ season, why: 'rows' }]);
    // With a player and an area too, every filter must hold.
    const both = await findSnaps(src(true), { package: some.id, area: 'safety_deep', sort: 'newest', limit: 500 });
    const only = await findSnaps(src(true), { package: some.id, sort: 'newest', limit: 500 });
    expect(both.matched).toBeLessThanOrEqual(only.matched);
  });
});
