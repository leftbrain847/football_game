/** Film Room masks and tries (#241): a mask and `findSnaps` over the same rows agree on two-point tries, by the documented rule (tries are snaps unless left out with `tries: false`). */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, digestSeason, finishYear, newDigestState, newWorld, pendingJobs, startYear, stepYear, yearInfo, yearLog, yearWeeks, type YearJob } from '../../src/league';
import { emptyDictionary, unpackSeasonIndex } from '../../src/league/warehouse';
import { areaMask, DEFAULT_ALIGNMENT_CONFIG, findSnaps, isTryRow, listPackages, newPackageBook, addSeason, packageMask, rowLooks, type FilmSource } from '../../src/league/filmroom';
import { isKickRow, PLAY_KINDS, type Warehouse } from '../../src/league/playlog';
import { SMALL } from './fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 2 }, schedule: { ...SMALL.schedule, gamesPerSeason: 2, byeWindow: { first: 1, last: 2 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const w0 = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
let j: YearJob = startYear(w0, TINY, { log: true });
while (pendingJobs(j).length) j = stepYear(j);
j = finishYear(j);
const real = yearLog(j)!, season = w0.franchise.clock.year;
const TRY = PLAY_KINDS.indexOf('twoPoint');
const scrimmage = real.plays.map((_, i) => i).filter((i) => !isKickRow(real.plays[i]!) && !isTryRow(real.plays[i]!));

// Hand-built: the season's own rows with some scrimmage snaps rewritten as two-point tries (the season index reads
// kind 1 as a try with down 0), picked where the default areas and a package are true so the tries matter.
// Two-point tries from the 2, and XFL-style tries (`tries.mode` = `xfl`: 1 from the 2, 2 from the 5, 3 from the 10): the
// game logs every try snap under the same kind (session.ts, match.ts), so the rows differ only by spot.
const XFL_SPOTS = [2, 5, 10];
const sample = scrimmage.filter((_, k) => k % 7 === 0);
const log: Warehouse = { ...real, plays: real.plays.map((r, i) => (sample.includes(i) ? Object.assign([...r], { [COL.kind]: TRY, [COL.yardsToGoal]: XFL_SPOTS[sample.indexOf(i) % XFL_SPOTS.length]! }) : r)) };
const tries = log.plays.map((r, i) => i).filter((i) => isTryRow(log.plays[i]!));
// Rows that were already tries in the season before the rewrite (the sim can play real ones), counted from `real`.
const naturalTries = real.plays.filter((r) => isTryRow(r)).length;
const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(j), info: yearInfo(j) });
const dict = emptyDictionary();
unpackSeasonIndex(d.index, dict);
const src: FilmSource = { id: 'w', seasons: () => [season], rollups: () => [d.rollup], dictionary: () => dict, index: async () => unpackSeasonIndex(d.index, dict), rows: async () => log };
const total = (m: Uint8Array): number => m.reduce((n, v) => n + v, 0);

describe('masks and findSnaps agree on two-point tries', () => {
  it('the fixture has tries, and the masks hold some on the lineups it asks about', () => {
    expect(sample.every((i) => isTryRow(log.plays[i]!))).toBe(true);
    expect(sample.every((i) => tries.includes(i))).toBe(true);
    expect(tries.length).toBe(sample.length + naturalTries);
    expect(tries.length).toBeGreaterThan(5);
    expect(DEFAULT_ALIGNMENT_CONFIG.areas.some((a) => tries.some((i) => areaMask(log, a)[i]))).toBe(true);
  });
  it('by area: findSnaps equals the mask, tries counted unless left out', async () => {
    let differs = 0;
    for (const a of DEFAULT_ALIGNMENT_CONFIG.areas) {
      const withTries = areaMask(log, a), plain = areaMask(log, a, false);
      for (const i of tries) expect(plain[i]).toBe(0);
      if (total(withTries) !== total(plain)) differs++;
      expect((await findSnaps(src, { area: a.id, sort: 'newest', limit: 500, tries: false })).matched).toBe(total(plain));
      expect((await findSnaps(src, { area: a.id, sort: 'newest', limit: 500 })).matched).toBe(total(withTries));
    }
    expect(differs).toBeGreaterThan(0);
  });
  it('by package: findSnaps equals the mask, tries counted unless left out', async () => {
    const book = newPackageBook();
    addSeason(book, season, log);
    const { off, def } = rowLooks(log);
    let differs = 0;
    for (const r of listPackages(book).slice(0, 12)) {
      const withTries = packageMask(log, r.id), plain = packageMask(log, r.id, undefined, false);
      for (const i of tries) expect(plain[i]).toBe(0);
      if (total(withTries) !== total(plain)) differs++;
      expect((await findSnaps(src, { package: r.id, sort: 'newest', limit: 500, tries: false })).matched).toBe(total(plain));
      expect((await findSnaps(src, { package: r.id, sort: 'newest', limit: 500 })).matched).toBe(total(withTries));
      if (r.side === 'off') expect(total(withTries)).toBe(r.snaps);
    }
    expect(differs).toBeGreaterThan(0);
    expect(tries.every((i) => off[i] && def[i])).toBe(true);
  });
  it('XFL-style tries (from the 5 and 10) are found by default and left out with tries: false', async () => {
    const far = tries.filter((i) => log.plays[i]![COL.yardsToGoal]! > 2);
    expect(far.some((i) => log.plays[i]![COL.yardsToGoal] === 5)).toBe(true);
    expect(far.some((i) => log.plays[i]![COL.yardsToGoal] === 10)).toBe(true);
    const all = await findSnaps(src, { sort: 'newest', limit: 500 });
    const rows = new Set(all.hits.map((h) => h.address.row));
    for (const i of far) expect(rows.has(i)).toBe(true);
    const out = await findSnaps(src, { sort: 'newest', limit: 500, tries: false });
    for (const i of tries) expect(out.hits.some((h) => h.address.row === i)).toBe(false);
  });
});
