import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import {
  checkpointIn, digestSeason, digestStateOf, yearInfo, yearWeeks, finishYear, franchiseOf, newDigestState, newFileFrom, newWorld, pendingJobs, replayPlay, resumeYear, simYear, snapshotOf,
  startYear, stateCheck, stepYear, unpackWarehouse, usableCheckpoint, weekLog, worldAtSeason, worldOf, yearLog, yearWorld, withCheckpoint, checkOf, checkpointOf, branchKey, lineageOf,
  COL, KICK_FLAGS, PLAY_KINDS, encodeSnapshot, decodeSnapshot, needsOf, booksOf, type CodecMemory, type SnapshotParts, type SeasonBooks, type LeagueWorld, type SeasonSnapshot, type YearJob, type LeagueSave,
} from '../../src/league';
import {
  unpackSeasonIndex, unpackLines, playerSeasonsOf, lineOfStats, unmappedStats, withFantasy, fantasyPoints, FANTASY_SCORING, emptyDictionary, unpackRollup, packRollup,
  type PlayerSeason, type PlayerWeek,
} from '../../src/league/warehouse';
import { SERIES_OUTCOMES } from '../../engine/src/series/series';
import { gameCheckOf } from '../../src/league/store/rewind';
import { SMALL } from './fixtures';
import { quickLearn } from './quick_learn';

const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });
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

  it('stored snapshots (format 3) decode exactly, share their parts across seasons, and every season\'s playbooks come back from its books chunk', () => {
    let memory: CodecMemory | null = null;
    const parts: Omit<SnapshotParts, 'books'> = { programs: {}, blobs: {}, people: {} }, books: Record<number, SeasonBooks> = {};
    const sizes: number[] = [];
    for (let i = 0; i < 5; i++) {
      // Through JSON both ways, as the store keeps chunks.
      const enc = encodeSnapshot(snaps[i]!, memory), body = enc.body, e = stored({ ...enc, body: null });
      parts.programs[e.season] = e.programs; parts.blobs[e.season] = e.blobs; parts.people[e.season] = e.people; books[e.season] = e.books;
      expect(needsOf(body).season).toBe(snaps[i]!.season);
      expect(JSON.stringify(decodeSnapshot(body, { ...parts, books: e.books })), `season ${i}`).toBe(JSON.stringify(snaps[i]));
      sizes.push(body.length + JSON.stringify([e.blobs, e.people, e.programs]).length);
      memory = e.memory;
    }
    // A later season stores far less than its snapshot as JSON (players' fixed details, shared film and programs reused).
    expect(sizes[4]!).toBeLessThan(JSON.stringify(snaps[4]).length * 0.5);
    // Season N's books, from its chunk alone (its snapshot body could be gone), equal the world's books at N.
    for (let i = 0; i < 5; i++) {
      const want = Object.fromEntries(Object.entries(worlds[i]!.adapt!.staffs).map(([t, st]) => [t, st.book]));
      expect(JSON.stringify(booksOf(stored(books[worlds[i]!.franchise.clock.year]!), parts.programs))).toBe(JSON.stringify(want));
    }
    // A snapshot stored twice for the same season (a restarted year) is whole again on its own.
    const again = encodeSnapshot(snaps[4]!, memory);
    expect(JSON.stringify(decodeSnapshot(again.body, { ...parts, books: again.books, blobs: { ...parts.blobs, [again.season]: again.blobs }, people: { ...parts.people, [again.season]: again.people }, programs: { ...parts.programs, [again.season]: again.programs } }))).toBe(JSON.stringify(snaps[4]));
  });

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
  it('a follow is no change to the games, in a file with a career record or with none yet (an empty record checks as none)', () => {
    const w = start(), withCareer = (career: unknown): LeagueWorld => ({ ...w, franchise: { ...w.franchise, extra: { ...w.franchise.extra, career } } });
    expect(w.franchise.extra?.['career']).toBeUndefined();
    const none = gameCheckOf(w), id = Object.keys(w.franchise.players)[0]!;
    // The first follow writes an empty record around it; unfollowing leaves the empty record.
    expect(gameCheckOf(withCareer({ games: [], players: {}, follow: [id] }))).toBe(none);
    expect(gameCheckOf(withCareer({ games: [], players: {}, follow: [] }))).toBe(none);
    // A record with something in it is part of the file a game is played from; a follow on top of it still is not.
    const kept = { games: [], players: { [id]: { l: [], sn: {}, m: [] } } };
    expect(gameCheckOf(withCareer({ ...kept, follow: [] }))).not.toBe(none);
    expect(gameCheckOf(withCareer({ ...kept, follow: [id] }))).toBe(gameCheckOf(withCareer({ ...kept, follow: [] })));
    // The whole-file check still sees every one of them.
    expect(checkOf(withCareer({ games: [], players: {}, follow: [id] }))).not.toBe(checkOf(w));
  });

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

  it('stats from the play log add up to the log: kicks, punts, two-point tries, lost fumbles, sacks taken', () => {
    const wh = yearLog(y)!, all = yearWeeks(y) as PlayerWeek[];
    const sum = (c: keyof PlayerWeek): number => all.reduce((n, r) => n + (r[c] as number), 0);
    const rows = (kind: string) => wh.plays.filter((r) => PLAY_KINDS[r[COL.kind]!] === kind);
    const good = (kind: string) => rows(kind).filter((r) => (r[COL.outcome]! & KICK_FLAGS.good) !== 0 && r[COL.kicker]! >= 0).length;
    expect(sum('fg_att')).toBe(rows('fieldGoal').filter((r) => r[COL.kicker]! >= 0).length);
    expect(sum('fg_made')).toBe(good('fieldGoal'));
    expect(sum('fg_made') + sum('fg_missed')).toBe(sum('fg_att'));
    expect(sum('pat_made')).toBe(good('extraPoint'));
    expect(sum('punts')).toBe(rows('punt').filter((r) => r[COL.kicker]! >= 0).length);
    expect(sum('fg_att') + sum('pat_att') + sum('punts')).toBeGreaterThan(0);
    const tries = rows('twoPoint').filter((r) => r[COL.outcome] === 2).length;
    expect(sum('rushing_2pt_conversions') + sum('receiving_2pt_conversions')).toBe(tries);
    expect(sum('receiving_2pt_conversions')).toBe(sum('passing_2pt_conversions'));
    const lost = rows('scrimmage').filter((r) => r[COL.outcome] === SERIES_OUTCOMES.indexOf('fumbleLost')).length;
    expect(sum('rushing_fumbles_lost') + sum('receiving_fumbles_lost') + sum('sack_fumbles_lost')).toBe(lost);
    // Every sack the defenses made, a passer took.
    expect(sum('sacks')).toBe(sum('def_sacks'));
    // A kicker's season keeps his longest field goal, not the sum.
    const seasons = playerSeasonsOf(all, info).filter((s) => s.fg_made > 1);
    for (const s of seasons) expect(s.fg_long).toBe(Math.max(...all.filter((w) => w.player_id === s.player_id && w.season_type === s.season_type).map((w) => w.fg_long)));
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
