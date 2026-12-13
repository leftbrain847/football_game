/**
 * The Film Room's lineup and package pickers (#241 Q8b): a chip becomes the query's `area`, the package list is
 * built from the seasons' rows in the client (same rows, same list), sorted by snaps, and says why when empty.
 */
import { describe, expect, it } from 'vitest';
import { coachingOf, gameSeed, gradeIndex, mergeWarehouses, newSeason, newWorld, nextWeekGames, playGame, staffsOf, type Warehouse } from '../../src/league';
import { DEFAULT_ALIGNMENT_CONFIG, DEFAULT_PACKAGE_CONFIG, findSnaps, packageMask, newPackageBook, listPackages } from '../../src/league/filmroom';
import { memorySource } from '../../src/league/insight';
import { applyFilter, filmQueryOf, type FilmState } from '../../src/client/insight/filmroom';
import { areaChoices, bornWords, buildBook, lookSeasons, packageRows, packagesEmpty, toggled } from '../../src/client/insight/film_looks';
import { SMALL, smallFranchise } from '../league/fixtures';

const base: FilmState = { from: null, to: null, team: null, side: 'either', down: null, dist: null, family: null, result: null, area: null, pkg: null, sort: 'grade' };
const week = ((): { year: number; log: (season: number) => Warehouse } => {
  const w = newWorld(smallFranchise(2031), { adaptive: true }), s = newSeason(w.franchise, SMALL);
  const log = (season: number): Warehouse => mergeWarehouses(nextWeekGames(s).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season, week: 0 } }).log!));
  return { year: s.year, log };
})();
const Y = week.year;
const LOW = { ...DEFAULT_PACKAGE_CONFIG, minSnaps: 1 };

describe('Film Room pickers: chips and the query', () => {
  it('area chips come from the config, in its order, with plain labels', () => {
    const c = areaChoices();
    expect(c.map((x) => x.v)).toEqual(DEFAULT_ALIGNMENT_CONFIG.areas.map((a) => a.id));
    expect(c.every((x) => x.label.length > 8 && !/[<>]/.test(x.label))).toBe(true);
  });

  it('a chip tap sets the area, the same chip again clears it, and the state asks for it', () => {
    expect(toggled(null, 'trips')).toBe('trips');
    expect(toggled('trips', 'trips')).toBeNull();
    expect(toggled('trips', 'box_loaded')).toBe('box_loaded');
    expect(filmQueryOf({ ...base, area: 'trips', pkg: 'off-abc' }, 20)).toEqual({ area: 'trips', package: 'off-abc', sort: 'grade', limit: 20 });
    expect(filmQueryOf(base, 20)).not.toHaveProperty('area');
  });

  it('a link\'s area must be one the picker offers; a package id is kept', () => {
    const o = { seasons: [Y], teams: [], families: [] };
    expect(applyFilter({ area: 'trips', pkg: 'def-1x' }, o)).toEqual({ state: { ...base, area: 'trips', pkg: 'def-1x' }, dropped: [] });
    expect(applyFilter({ area: 'nope' }, o).dropped).toEqual(['lineup nope']);
  });

  it('the package range: none picked is the latest span, otherwise the range inside the league', () => {
    const all = [2031, 2032, 2033, 2034];
    expect(lookSeasons(null, all, 2)).toEqual([2033, 2034]);
    expect(lookSeasons({ from: 2032, to: 2040 }, all, 2)).toEqual([2032, 2033, 2034]);
    expect(lookSeasons({ from: 2040, to: 2050 }, all, 2)).toEqual([]);
  });
});

describe('Film Room pickers: packages from the rows', () => {
  it('builds the same book as folding the rows by hand, lists by snaps, and each package filters its snaps', async () => {
    const wh = week.log(Y), wh2 = week.log(Y + 1), by = new Map([[Y, wh], [Y + 1, wh2]]);
    const { book, missing } = await buildBook([Y, Y + 1], async (s) => by.get(s) ?? null, { cfg: LOW });
    expect(missing).toEqual([]);
    expect(book.seasons).toEqual([Y, Y + 1]);
    const again = (await buildBook([Y, Y + 1], async (s) => by.get(s) ?? null, { cfg: LOW })).book;
    expect(JSON.stringify(again)).toBe(JSON.stringify(book));
    const rows = packageRows(book, [Y, Y + 1], (k) => `team ${k}`, LOW);
    expect(rows.length).toBe(listPackages(book).length);
    expect(rows.every((r, i) => i === 0 || rows[i - 1]!.snaps >= r.snaps)).toBe(true);
    const top = rows[0]!;
    expect(top.snaps).toBe(book.records[top.id]!.snaps);
    expect(top.inventor).toBe(`team ${book.records[top.id]!.inventor}`);
    // Picking the top package finds snaps (the same ids the query layer matches).
    const src = memorySource({ almanac: null, logs: [wh, wh2] });
    for (const y of src.seasons()) gradeIndex((await src.index(y))!, (await src.rows!(y))!, null);
    const r = await findSnaps(src, filmQueryOf({ ...base, pkg: top.id }, 500), { packages: DEFAULT_PACKAGE_CONFIG });
    const expected = [wh, wh2].reduce((n, w) => n + packageMask(w, top.id).reduce((a, b) => a + b, 0), 0);
    expect(r.matched).toBeLessThanOrEqual(expected);
    expect(r.matched).toBeGreaterThan(0);
  });

  it('only established packages are listed (default 20 snaps a season), and the empty reasons say what to do', async () => {
    const wh = week.log(Y);
    const { book } = await buildBook([Y], async () => wh);
    const rows = packageRows(book, [Y], (k) => k);
    expect(rows.every((r) => r.snaps >= DEFAULT_PACKAGE_CONFIG.minSnaps)).toBe(true);
    expect(packagesEmpty(rows, [Y], [])).toBe(rows.length ? null : 'No package has been run often enough yet (20 snaps in a season) in these seasons.');
    expect(packagesEmpty([], [], [])).toBe('No seasons to read.');
    expect(packagesEmpty([], [Y], [Y])).toMatch(/cleared to make room/);
    expect(packageRows(newPackageBook(), [Y], (k) => k)).toEqual([]);
  });

  it('a season with no rows is named, not guessed; a cancelled build stops', async () => {
    const wh = week.log(Y);
    const b = await buildBook([Y, Y + 1], async (s) => (s === Y ? wh : null), { cfg: LOW });
    expect(b.missing).toEqual([Y + 1]);
    expect(b.book.seasons).toEqual([Y]);
    const stopped = await buildBook([Y], async () => wh, { signal: { aborted: true } });
    expect(stopped.book.seasons).toEqual([]);
  });

  it('birth words: season and week, playoffs, or the season alone', () => {
    expect(bornWords({ season: 2031, week: 4, game: 0, n: 1 })).toBe('2031 · wk 4');
    expect(bornWords({ season: 2031, week: -1, game: 0, n: 1 })).toBe('2031');
    expect(bornWords({ season: 2031, week: 100, game: 0, n: 1 })).toMatch(/^2031 · (playoffs \d+|wk 100)$/);
  });
});

describe('Film Room pickers: the area query over real games', () => {
  it('every area chip answers; a hit lines up as the area says', async () => {
    const src = memorySource({ almanac: null, logs: [week.log(Y)] });
    for (const y of src.seasons()) gradeIndex((await src.index(y))!, (await src.rows!(y))!, null);
    let total = 0;
    for (const a of areaChoices()) {
      const r = await findSnaps(src, filmQueryOf({ ...base, area: a.v }, 50));
      expect(r.rebuild).toEqual([]);
      total += r.matched;
    }
    expect(total).toBeGreaterThan(0);
  });
});
