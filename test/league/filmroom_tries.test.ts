/** Film Room masks and tries (#241): a mask and `findSnaps` over the same rows agree on two-point tries, by the documented rule (tries only when asked). */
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
const sample = scrimmage.filter((_, k) => k % 7 === 0);
const log: Warehouse = { ...real, plays: real.plays.map((r, i) => (sample.includes(i) ? Object.assign([...r], { [COL.kind]: TRY }) : r)) };
const tries = log.plays.map((r, i) => i).filter((i) => isTryRow(log.plays[i]!));
const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(j), info: yearInfo(j) });
const dict = emptyDictionary();
unpackSeasonIndex(d.index, dict);
const src: FilmSource = { id: 'w', seasons: () => [season], rollups: () => [d.rollup], dictionary: () => dict, index: async () => unpackSeasonIndex(d.index, dict), rows: async () => log };
const total = (m: Uint8Array): number => m.reduce((n, v) => n + v, 0);

describe('masks and findSnaps agree on two-point tries', () => {
  it('the fixture has tries, and the masks hold some on the lineups it asks about', () => {
    expect(tries.length).toBe(sample.length);
    expect(tries.length).toBeGreaterThan(5);
    expect(DEFAULT_ALIGNMENT_CONFIG.areas.some((a) => tries.some((i) => areaMask(log, a, true)[i]))).toBe(true);
  });
  it('by area: findSnaps equals the mask, tries left out unless asked', async () => {
    let differs = 0;
    for (const a of DEFAULT_ALIGNMENT_CONFIG.areas) {
      const plain = areaMask(log, a), withTries = areaMask(log, a, true);
      for (const i of tries) expect(plain[i]).toBe(0);
      if (total(withTries) !== total(plain)) differs++;
      expect((await findSnaps(src, { area: a.id, sort: 'newest', limit: 500 })).matched).toBe(total(plain));
      expect((await findSnaps(src, { area: a.id, sort: 'newest', limit: 500, tries: true })).matched).toBe(total(withTries));
    }
    expect(differs).toBeGreaterThan(0);
  });
  it('by package: findSnaps equals the mask, tries left out unless asked', async () => {
    const book = newPackageBook();
    addSeason(book, season, log);
    const { off, def } = rowLooks(log);
    let differs = 0;
    for (const r of listPackages(book).slice(0, 12)) {
      const plain = packageMask(log, r.id), withTries = packageMask(log, r.id, undefined, true);
      for (const i of tries) expect(plain[i]).toBe(0);
      if (total(withTries) !== total(plain)) differs++;
      expect((await findSnaps(src, { package: r.id, sort: 'newest', limit: 500 })).matched).toBe(total(plain));
      expect((await findSnaps(src, { package: r.id, sort: 'newest', limit: 500, tries: true })).matched).toBe(total(withTries));
      if (r.side === 'off') expect(total(withTries)).toBe(r.snaps);
    }
    expect(differs).toBeGreaterThan(0);
    expect(tries.every((i) => off[i] && def[i])).toBe(true);
  });
});
