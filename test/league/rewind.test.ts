import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import {
  checkpointIn, digestSeason, digestStateOf, yearInfo, yearWeeks, finishYear, franchiseOf, newDigestState, newFileFrom, newWorld, pendingJobs, replayPlay, resumeYear, simYear, snapshotOf,
  startYear, stateCheck, stepYear, unpackWarehouse, usableCheckpoint, weekLog, worldAtSeason, worldOf, yearLog, yearWorld, withCheckpoint, checkOf, checkpointOf, branchKey, lineageOf,
  COL, type LeagueWorld, type SeasonSnapshot, type YearJob, type LeagueSave,
} from '../../src/league';
import {
  unpackSeasonIndex, unpackLines, playerSeasonsOf, lineOfStats, unmappedStats, withFantasy, fantasyPoints, FANTASY_SCORING, emptyDictionary, unpackRollup, packRollup,
  type PlayerSeason, type PlayerWeek,
} from '../../src/league/warehouse';
import { SMALL } from './fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const start = (): LeagueWorld => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
/** Through JSON, as the store keeps it. */
const stored = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const saveOf = (w: LeagueWorld): LeagueSave => { const { franchise: _f, ...rest } = w; return rest; };
/** JSON with keys sorted: the same value whatever order its keys were spread in. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));

/** A year played straight through, keeping its log. */
function wholeYear(w: LeagueWorld): YearJob {
  let j = startYear(w, TINY, { log: true });
  while (pendingJobs(j).length) j = stepYear(j);
  return finishYear(j);
}

describe('rewind: any season start comes back exactly', () => {
  // Five seasons simmed; a snapshot as each began (as the sim stores them).
  const worlds: LeagueWorld[] = [start()], snaps: SeasonSnapshot[] = [];
  for (let i = 0; i < 5; i++) { snaps.push(stored(snapshotOf(worlds[i]!, TINY, 'T1'))); worlds.push(simYear(worlds[i]!, TINY)); }
  const later = stored(saveOf(worlds[5]!));

  it('the world at each season start, rebuilt from its snapshot and a later save, is the world as it was', { timeout: 60_000 }, () => {
    for (let i = 0; i < 5; i++) expect(JSON.stringify(worldAtSeason(snaps[i]!, later)), `season ${i}`).toBe(JSON.stringify(worlds[i]));
    // Old enough that its history is cut from the later save (more seasons than keep full film).
    expect(worlds[4]!.history.length).toBeGreaterThan(TINY.history.tapeSeasons);
    expect(snaps[4]!.world.history.length).toBe(TINY.history.tapeSeasons);
    expect(worlds[5]!.hall.length + worlds[4]!.hall.length).toBeGreaterThanOrEqual(0);
  });

  it('a new file from a season start is that world, with its own place in the store and the original untouched', async () => {
    const from = franchiseOf(stored(worlds[5]!), 'T1'), before = JSON.stringify(from);
    const f = await newFileFrom(snaps[3]!, from, { key: branchKey(lineageOf(from), snaps[3]!.season, 0) });
    expect(JSON.stringify(from)).toBe(before);
    expect(f.week).toBe(0);
    expect(f.state.userTeamId).toBe('T1');
    expect(f.state.clock.year).toBe(worlds[3]!.franchise.clock.year);
    // Simmed on, the new file plays the season the original played from there.
    expect(canon(simYear(yearWorld(f.state), TINY))).toBe(canon({ ...worlds[4]!, franchise: { ...worlds[4]!.franchise, extra: { ...worlds[4]!.franchise.extra, league: null, plays: f.lineage } } }));
    expect(lineageOf(f.state)).toEqual({ world: `league-21~${snaps[3]!.season}`, parent: { world: 'league-21', from: snaps[3]!.season } });
  });
});

describe('rewind: a week inside a season', () => {
  const w0 = start(), whole = wholeYear(w0);

  it('a year resumed from a checkpoint is the year played straight through (world and every row)', () => {
    let j = startYear(w0, TINY, { log: true });
    while (j.season.week < 2) j = stepYear(j);
    const cp = stored(checkpointOf(j, 7)!);
    expect(cp.week).toBe(2);
    const logs = [weekLog(j, 1)!, weekLog(j, 2)!].map(stored);
    let r = resumeYear(w0, TINY, cp.season, { log: true, logs });
    while (pendingJobs(r).length) r = stepYear(r);
    r = finishYear(r);
    expect(JSON.stringify(r.world)).toBe(JSON.stringify(whole.world));
    expect(JSON.stringify(yearLog(r))).toBe(JSON.stringify(yearLog(whole)));
  });

  it('a new file from the end of week 2: its checkpoint fits it, and simming it on gives the original season', async () => {
    const from = franchiseOf(simYear(w0, TINY), 'T2');
    const snap = stored(snapshotOf(w0, TINY, 'T2'));
    const f = await newFileFrom(snap, from, { week: 2, key: 'k' });
    expect(f.week).toBe(2);
    expect(f.parts.map((p) => p.week)).toEqual([1, 2]);
    const cp = usableCheckpoint(stored(f.state));
    expect(cp?.week).toBe(2);
    let r = resumeYear(yearWorld(f.state), TINY, cp!.season, { log: true, logs: f.parts.map((p) => ({ order: p.week * 1000, log: p.log })) });
    while (pendingJobs(r).length) r = stepYear(r);
    expect(JSON.stringify(yearLog(r))).toBe(JSON.stringify(yearLog(whole)));
    // A file changed since the checkpoint starts the year over instead.
    const edited = { ...f.state, seed: f.state.seed + 1 };
    expect(usableCheckpoint(edited)).toBeNull();
    expect(checkpointIn(withCheckpoint(f.state, null))).toBeNull();
    expect(checkOf(worldOf(withCheckpoint(f.state, null)))).toBe(cp!.check);
  });
});

describe('a season digest: index, rollup, kept plays and player lines from the play log', () => {
  const w0 = start(), y = wholeYear(w0), log = yearLog(y)!;
  const season = w0.franchise.clock.year, info = yearInfo(y);
  const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(y), info });

  it('one index row per play; the kept plays replay exactly', () => {
    expect(unpackSeasonIndex(d.index, emptyDictionary()).rows).toBe(log.plays.length);
    expect(d.keep.rows.length).toBeGreaterThan(0);
    const kept = unpackWarehouse(d.keep.plays);
    expect(kept.plays.length).toBe(d.keep.rows.length);
    kept.plays.forEach((r, i) => {
      expect(r[COL.check]).toBe(log.plays[d.keep.rows[i]!]![COL.check]);
      if (r[COL.kind]! <= 1) expect(stateCheck(replayPlay(kept, i).state)).toBe(r[COL.check]);
    });
  });

  it('player weeks and seasons: nflverse-named, from the box scores and the log; a season is the sum of its weeks', () => {
    const weeks = unpackLines(d.weeks), seasons = unpackLines(d.lines);
    expect(weeks.kind).toBe('weeks');
    expect(seasons.kind).toBe('seasons');
    expect(weeks.rows).toEqual(yearWeeks(y));
    const rows = seasons.rows as PlayerSeason[];
    expect(rows).toEqual(playerSeasonsOf(yearWeeks(y), info));
    expect(unmappedStats()).toEqual([]);
    // The regular season's box score is the same as the season's own totals (the playoffs are their own rows).
    for (const r of rows.filter((x) => x.season_type === 'REG')) {
      const want = y.season.players[r.player_id]?.line ?? {};
      expect(lineOfStats(r), r.player_id).toEqual(Object.fromEntries(Object.entries(want).filter(([, v]) => v)));
    }
    const qb = rows.filter((r) => r.position === 'QB' && r.season_type === 'REG').sort((a, b) => b.passing_yards - a.passing_yards)[0]!;
    expect(qb.source).toBe('sim');
    expect(qb.offense_snaps).toBeGreaterThan(0);
    expect(qb.defense_snaps).toBe(0);
    expect(qb.games).toBeGreaterThan(0);
    expect(withFantasy(qb).fantasy_points).toBeCloseTo(qb.passing_yards * 0.04 + qb.passing_tds * 4 - qb.interceptions * 2 + qb.rushing_yards * 0.1 + qb.rushing_tds * 6 + qb.receiving_yards * 0.1 + qb.receiving_tds * 6, 1);
    expect(fantasyPoints({ receptions: 10 }, FANTASY_SCORING.ppr)).toBe(10);
    expect(fantasyPoints({ receptions: 10 }, FANTASY_SCORING.halfPpr)).toBe(5);
    // Every week row knows its opponent.
    expect((weeks.rows as PlayerWeek[]).filter((r) => r.recent_team).every((r) => r.opponent_team && r.opponent_team !== r.recent_team)).toBe(true);
  });

  it('the state after seasons comes back from their rollups alone (a new file starts from it)', () => {
    const y2 = wholeYear(y.world!), s2 = y.world!.franchise.clock.year;
    const d2 = digestSeason(yearLog(y2)!, d.state, { season: s2, rules: y.world!.rules, weeks: yearWeeks(y2), info: yearInfo(y2) });
    const back = digestStateOf([d.rollup, d2.rollup].map((r) => unpackRollup(packRollup(r))));
    expect(new Set(back.seen.families)).toEqual(new Set(d2.state.seen.families));
    expect(new Set(back.seen.programs)).toEqual(new Set(d2.state.seen.programs));
    expect(d2.keep.flags.filter((f) => f.kind === 'firstFamily').every((f) => !d.state.seen.families.includes(f.subject!))).toBe(true);
  });
});
