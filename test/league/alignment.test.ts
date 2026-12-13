/** Film Room alignment (#241 Q8): every player's spot off the ball, from the log alone, and the search by area. */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, digestSeason, finishYear, newDigestState, newWorld, pendingJobs, startYear, stepYear, yearInfo, yearLog, yearWeeks, type YearJob } from '../../src/league';
import { emptyDictionary, unpackSeasonIndex } from '../../src/league/warehouse';
import { alignmentOf, areaMask, DEFAULT_ALIGNMENT_CONFIG, findSnaps, inArea, type Aligned, type AlignArea, type FilmSource } from '../../src/league/filmroom';
import { isKickRow, PLAY_LOG } from '../../src/league/playlog';
import { SMALL } from './fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 2 }, schedule: { ...SMALL.schedule, gamesPerSeason: 2, byeWindow: { first: 1, last: 2 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const w0 = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
let j: YearJob = startYear(w0, TINY, { log: true });
while (pendingJobs(j).length) j = stepYear(j);
j = finishYear(j);
const log = yearLog(j)!, season = w0.franchise.clock.year;
const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(j), info: yearInfo(j) });
const snaps = log.plays.map((r, i) => i).filter((i) => !isKickRow(log.plays[i]!));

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
    const deep = areaMask(log, DEFAULT_ALIGNMENT_CONFIG.areas.find((a) => a.id === 'safety_deep')!).reduce((n, v) => n + v, 0);
    expect(deep).toBeGreaterThan(0);
    expect(deep).toBeLessThan(snaps.length);
    expect((await findSnaps(src(true), { area: 'nope', sort: 'newest' })).matched).toBe(0);
    expect((await findSnaps(src(false), { area: 'trips', sort: 'newest' })).rebuild).toEqual([{ season, why: 'rows' }]);
    expect(COL.game).toBeDefined();
  });
});
