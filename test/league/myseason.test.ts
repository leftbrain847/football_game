import { describe, expect, it } from 'vitest';
import { draftOf, emptyBox, generateFranchise, simRest, simToUserPick, startDraft, type FranchiseState } from '../../src/franchise';
import { newSeason, newWorld, pauseCheckpoint, pendingJobs, resumeYear, startYear, stepYear, withResults, withFedPicks, type LeagueWorld, type YearJob } from '../../src/league';
import { carryYear, checkOf, checkpointIn, withCheckpoint, yearWorld } from '../../src/league/store/rewind';
import {
  feedPlayed, gameKey, heldJob, playedOf, recordWords, resultOf, seasonView, stopHere, teamSchedule, weekResults, withPlayed, type PlayedGame,
} from '../../src/league/myseason';
import { SMALL } from './fixtures';
import { quickLearn } from './quick_learn';

const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 4 } });
const franchise = (): FranchiseState => { const f = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }); return { ...f, userTeamId: f.league.teams[0]!.id }; };
const world = (): LeagueWorld => newWorld(franchise(), { adaptive: true });
const played = (job: { home: string; away: string; season?: number; week?: number }, score: [number, number]): PlayedGame =>
  ({ key: gameKey(job), year: job.season ?? 0, week: job.week ?? 0, home: job.home, away: job.away, score, box: emptyBox(), snaps: {}, plays: 0 });

describe('your schedule', () => {
  it('every week once: a game (home or away) or a bye, the next one marked, results as W/L/T from your side', () => {
    const f = franchise(), me = f.userTeamId!, s = newSeason(f, TINY);
    const rows = teamSchedule(s, me);
    expect(rows.map((r) => r.week)).toEqual([1, 2, 3, 4]);
    expect(rows.filter((r) => r.kind === 'game').length).toBe(s.schedule.gamesPerTeam);
    expect(rows.filter((r) => r.kind === 'bye').length).toBe(4 - s.schedule.gamesPerTeam);
    expect(rows[0]!.next).toBe(true);
    for (const r of rows.filter((x) => x.kind === 'game')) {
      const g = s.schedule.games.find((x) => x.week === r.week && (x.home === me || x.away === me))!;
      expect(r.home).toBe(g.home === me);
      expect(r.opponent).toBe(r.home ? g.away : g.home);
    }
    // After a week with a 10–17 home loss.
    const g1 = s.schedule.games.find((x) => x.week === 1 && (x.home === me || x.away === me));
    if (g1) {
      const after = { ...s, week: 1, games: [{ id: g1.id, week: 1, home: g1.home, away: g1.away, score: (g1.home === me ? [10, 17] : [17, 10]) as [number, number], ot: false, plays: 100 }] };
      const r = teamSchedule(after, me);
      expect(r[0]!.result).toEqual({ us: 10, them: 17, outcome: 'L', ot: false });
      expect(r[0]!.next).toBe(false);
      expect(r[1]!.next).toBe(true);
    }
    expect(recordWords({ w: 9, l: 7, t: 1 })).toBe('9–7–1');
    expect(recordWords({ w: 3, l: 0, t: 0 })).toBe('3–0');
  });

  it('the season view before kickoff: week 1 due, your game in it (or a bye)', () => {
    const f = franchise(), v = seasonView(f, f.userTeamId!, TINY);
    expect(v.stage).toBe('preseason');
    expect(v.due.length).toBe(newSeason(f, TINY).schedule.games.filter((g) => g.week === 1).length);
    expect(v.due.every((j) => j.week === 1 && j.season === f.clock.year)).toBe(true);
    if (v.mine) expect([v.mine.home, v.mine.away]).toContain(f.userTeamId);
  });
});

describe('played games', () => {
  it('a played game is its result: the winner by score, a tie stands, nothing else invented', () => {
    const job = { home: 'a', away: 'b', season: 2030, week: 3 };
    expect(resultOf(played(job, [21, 14])).winner).toBe('a');
    expect(resultOf(played(job, [7, 14])).winner).toBe('b');
    expect(resultOf(played(job, [10, 10])).winner).toBeNull();
    expect(resultOf(played(job, [21, 14])).injuries).toEqual([]);
    expect(gameKey(job)).toBe('2030:3:b@a');
  });

  it('kept for its year only, and never part of the world the year is simmed from', () => {
    const f = franchise(), g = played({ home: 'x', away: 'y', season: f.clock.year, week: 1 }, [3, 0]);
    const s = withPlayed(f, g);
    expect(playedOf(s, f.clock.year)[g.key]).toEqual(g);
    expect(playedOf(s, f.clock.year + 1)).toEqual({});
    expect(checkOf(yearWorld(s))).toBe(checkOf(yearWorld(f)));
  });

  it('a week’s results: played ones from the person, the rest simmed, in job order; playoffs fed one at a time', () => {
    let j: YearJob = startYear(world(), TINY);
    const jobs = pendingJobs(j), mineJob = jobs[1]!, p = played(mineJob, [30, 0]);
    const simmed = jobs.filter((x) => x !== mineJob).map((x) => resultOf(played(x, [1, 0])));
    const all = weekResults(jobs, { [p.key]: p }, simmed);
    expect(all[1]!.score).toEqual([30, 0]);
    expect(all.length).toBe(jobs.length);
    // Nothing fed in the regular season unless every game left in the week was played.
    expect(feedPlayed(j, { [p.key]: p })).toBe(j);
    j = withResults(j, all);
    expect(j.season.week).toBe(1);
    expect(j.season.games.find((g) => g.home === mineJob.home && g.away === mineJob.away)!.score).toEqual([30, 0]);
  });
});

describe('where a run stops', () => {
  it('before a week, before your unplayed game (not one you asked to sim), at the season’s end until the draft is in', () => {
    const w = world(), me = w.franchise.league.teams[0]!.id, j = startYear(w, TINY), year = j.season.year;
    const due = pendingJobs(j), mineJob = due.find((x) => x.home === me || x.away === me);
    expect(stopHere(j, { year, team: me, week: 1 }, {})).toBe('week');
    expect(stopHere(j, { year, team: me, week: 2 }, {})).toBeNull();
    expect(stopHere(j, { year: year + 1, team: me, week: 1 }, {})).toBeNull();
    if (mineJob) {
      expect(stopHere(j, { year, team: me, myGame: true }, {})).toBe('game');
      expect(heldJob({ year, team: me, myGame: true }, mineJob, {})).toBe(true);
      expect(stopHere(j, { year, team: me, myGame: true, skip: gameKey(mineJob) }, {})).toBeNull();
      const p = played(mineJob, [1, 0]);
      expect(stopHere(j, { year, team: me, myGame: true }, { [p.key]: p })).toBeNull();
    }
    // A pause part-way through the playoffs replays the bracket: his earlier round, past which he already went (his skip
    // or a game he played is a later round), is not held again (it would stop the run on it for ever, round by round).
    const r1 = { home: me, away: 'x', season: year, week: 101 } as Parameters<typeof heldJob>[1];
    const r2 = { ...r1, week: 102 };
    expect(heldJob({ year, team: me, myGame: true }, r1, {})).toBe(true);
    expect(heldJob({ year, team: me, myGame: true, skip: gameKey(r2) }, r1, {})).toBe(false);
    const p2 = played(r2, [1, 0]);
    expect(heldJob({ year, team: me, myGame: true }, r1, { [p2.key]: p2 })).toBe(false);
    expect(heldJob({ year, team: me, myGame: true, skip: gameKey(r1) }, r2, {})).toBe(true);
    // Mid-week: never.
    const mid = stepYear(j);
    expect(stopHere(mid, { year, team: me, week: 1 }, {})).toBeNull();
    // Season over: the draft, unless its picks are all in.
    let end = j;
    while (end.stage !== 'offseason') end = stepYear(end);
    expect(stopHere(end, { year, team: me, draft: true }, {})).toBe('draft');
    expect(stopHere(end, { year, team: me, draft: true }, {}, true)).toBeNull();
    expect(stopHere(end, { year, team: me }, {})).toBeNull();
  }, 120_000);

  it('part-way through the playoffs: the bracket so far and the game due, and the year resumes the same', () => {
    const w = world();
    let j = startYear(w, TINY);
    while (!(j.stage === 'playoffs' && j.playoffs!.played === 1)) j = stepYear(j);
    const cp = pauseCheckpoint(j, 7)!;
    expect(cp.bracket!.games.length).toBe(1);
    expect(cp.bracket!.next).toEqual(pendingJobs(j)[0]);
    const team = cp.bracket!.next!.home, rows = teamSchedule(cp.season, team, cp.bracket);
    expect(rows.at(-1)!.kind).toBe('playoff');
    expect(rows.at(-1)!.next).toBe(true);
    // Resumed from the regular season's end: the playoffs again, the same games, the same world.
    let a = j, b = resumeYear(w, TINY, structuredClone(cp.season));
    while (a.stage !== 'done') a = stepYear(a);
    while (b.stage !== 'done') b = stepYear(b);
    expect(JSON.stringify(b.world)).toBe(JSON.stringify(a.world));
    // A finished season resumes at its offseason.
    let c = startYear(w, TINY);
    while (c.stage !== 'offseason') c = stepYear(c);
    const done = pauseCheckpoint(c, 7)!;
    expect(done.season.champion).not.toBeNull();
    expect(resumeYear(w, TINY, structuredClone(done.season)).stage).toBe('offseason');
  }, 120_000);

  it('a file changed between weeks carries its year on (the checkpoint stamped again), a stale year’s isn’t touched', () => {
    const f = franchise(), w = yearWorld(f);
    let j = startYear(w, TINY);
    j = stepYear(stepYear(j));
    while (j.week.length) j = stepYear(j);
    const s = withCheckpoint(f, pauseCheckpoint(j, checkOf(w))!);
    const edited = { ...s, extra: { ...s.extra, note: 'changed' } };
    expect(checkpointIn(carryYear(s))).toBe(checkpointIn(s));
    const carried = checkpointIn(carryYear(edited))!;
    expect(carried.check).toBe(checkOf(yearWorld(edited)));
    expect(carried.season).toBe(checkpointIn(s)!.season);
    const stale = { ...edited, clock: { ...edited.clock, year: edited.clock.year + 1 } };
    expect(carryYear(stale)).toBe(stale);
  }, 120_000);
});

describe('the draft room’s picks', () => {
  it('fed picks are made as long as they fit; the AI picks the rest; none is the AI’s draft', () => {
    const f = franchise(), started = startDraft(f, 'rookie');
    const ai = simRest(started), aiPicks = draftOf(ai)!.picks;
    expect(draftOf(simRest(withFedPicks(started, aiPicks)))!.picks).toEqual(aiPicks);
    // Your first pick: someone the AI didn't take there.
    const atMe = simToUserPick(started), d = draftOf(atMe)!, mineNo = d.picks.length;
    const other = d.pool.find((id) => id !== aiPicks[mineNo]!.playerId && !d.picks.some((p) => p.playerId === id))!;
    const fed = [...d.picks, { no: mineNo + 1, round: 1, teamId: d.order[mineNo]!, playerId: other, by: 'user' as const }];
    const out = draftOf(simRest(withFedPicks(started, fed)))!.picks;
    expect(out[mineNo]!.playerId).toBe(other);
    expect(out[mineNo]!.by).toBe('user');
    // A pick that no longer fits (someone already taken) stops the feed there.
    const bad = [...fed, { ...fed[0]!, no: mineNo + 2 }];
    expect(draftOf(withFedPicks(started, bad))!.picks.length).toBe(mineNo + 1);
  });
});
