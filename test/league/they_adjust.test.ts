/** Defenses learn from the games you play (docs/decisions/they_adjust.md): on the league's film, in the game itself, and before you meet. */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { coachingOf, franchiseOf, newWorld, startJob, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, studyFilm, withSeasonFilm } from '../../src/league/adapt/learn';
import { DEFAULT_FAMILIARITY, DEFAULT_WATCHED, familiarity } from '../../src/league/adapt/staff';
import { addLiveFilm, liveFilmsOf, staffsWithLiveFilm, untaped } from '../../src/league/livefilm';
import { emptyTape, mergeTape, type GameRun, type TapeLine } from '../../src/league/match';
import { filmOf, resultOf, tapeOf, type PlayedGame } from '../../src/league/myseason';
import { emptyBox } from '../../src/franchise/career/stats';
import { yourCoachOf } from '../../src/game/staff_calls';
import { sameGame } from '../../src/league/runner';
import { applyWeek, newSeason, playoffJobs, readyFor, regularSeasonOver, staffsOf, weekJobs, type GameJob } from '../../src/league/season';
import { SMALL, smallFranchise } from './fixtures';

const f0 = smallFranchise(11), T = f0.league.teams.map((t) => t.id), [me, opp, next, other] = T as [string, string, string, string], N = T.length;
const w: LeagueWorld = newWorld({ ...f0, userTeamId: me }, { adaptive: true }), staffs = w.adapt!.staffs, pid = 'new.play';
const line = (n: number): TapeLine => [n, 0, 0, 0, 0, 50 * n] as unknown as TapeLine;
const game = (n: number, against = opp): PlayedGame => ({
  key: `k${against}`, year: 2027, week: 1, home: me, away: against, score: [7, 0], box: emptyBox(), snaps: {}, plays: n,
  film: { plays: { [pid]: line(n) }, teams: { [me]: { [pid]: line(n) }, [against]: { 'base.slants': line(30) } }, matchups: { [`zone+0|${pid}`]: line(n) }, sits: {}, defSits: {} },
});
const knows = (team: string, them: string, film = tapeOf(game(10))): number => { const c = coachingOf(w)!; return familiarity(staffsOf(c, team, them, film)![0].staff, pid, N); };
const at = (x: number): number => x / (x + DEFAULT_FAMILIARITY.halfSnaps);

describe('a game you play is on the film', () => {
  it('counts as any league game does, and more for the defense that faced it and the one that meets you next', () => {
    expect(resultOf(game(10)).tape.plays[pid]![0]).toBe(10);
    expect(resultOf({ ...game(10), film: undefined as never }).tape).toEqual(emptyTape());
    const tape = 10 / N, { faced, scouted } = DEFAULT_WATCHED;
    expect(knows(other, next)).toBeCloseTo(at(tape), 10);
    expect(knows(opp, next)).toBeCloseTo(at(tape + 10 * faced), 10);
    expect(knows(next, me)).toBeCloseTo(at(tape + 10 * scouted), 10);
    expect(knows(opp, me)).toBeCloseTo(at(tape + 10 * (faced + scouted)), 10);
    // Two games add up.
    expect(knows(next, me, mergeTape(tapeOf(game(10)), tapeOf(game(6, other))))).toBeCloseTo(at(16 / N + 16 * scouted), 10);
  });

  it('goes at the rate defenses learn: nothing at Off, half at Slow', () => {
    const film = tapeOf(game(10)), st = staffs[opp]!, x = (rate: number): number => { const s = readyFor(withSeasonFilm(st, film, undefined, { offense: 1, defense: rate }), film, me, rate); return familiarity(s, pid, N); };
    expect(x(0)).toBe(0);
    expect(x(0.5)).toBeCloseTo(at(0.5 * (10 / N + 30)), 10);
    expect(x(2)).toBeCloseTo(at(2 * (10 / N + 30)), 10);
  });

  it('lasts past the season and fades with the rest of its film; a league nobody plays in is untouched', () => {
    const s = studyFilm(1, 2028, staffs[opp]!, tapeOf(game(10)), 0.5);
    expect(s.watched).toEqual({ [pid]: 20 });
    expect(studyFilm(1, 2029, s, emptyTape(), 0.5).watched).toEqual({ [pid]: 10 });
    expect(studyFilm(1, 2028, staffs[opp]!, tapeOf(game(10)), 0.5, DEFAULT_ADAPT_CONFIG, { offense: 1, defense: 0 }).watched).toBeUndefined();
    const simmed = { ...tapeOf(game(10)) }; delete simmed.live;
    expect(studyFilm(1, 2028, staffs[opp]!, simmed, 0.5).watched).toBeUndefined();
    expect(readyFor(staffs[opp]!, simmed, me)).toBe(staffs[opp]);
  });

  it('is counted once for your own coach, who has it from your film too', () => {
    const film = { games: 1, plays: { [pid]: [10, 5] as [number, number] }, defense: {} }, st = franchiseOf(w, me);
    const season = addLiveFilm(st, me, film, undefined, true), friendly = addLiveFilm(season, me, film);
    const year = st.clock.year, n = (s: typeof st): number => staffsWithLiveFilm(staffs, liveFilmsOf(s), year)[me]!.beliefs[pid]?.[0] ?? 0;
    expect(n(season)).toBe(0);
    expect(n(friendly)).toBe(10);
    expect(liveFilmsOf(friendly)![me]![String(year)]!.plays[pid]![0]).toBe(20);
    expect(untaped(undefined)).toBeUndefined();
  });
});

describe('a playoff game you play', () => {
  const f = f0, cfg = { ...SMALL, playoffs: { ...SMALL.playoffs, perConference: 4 } };
  /** The bracket walked with stand-in results (the home team wins), `mine` of its games played by a person: every job in order, and the season. */
  const walk = (mine: number, f0 = f, at = (n: number): boolean => n <= mine) => {
    let s = newSeason(f0, cfg);
    while (!regularSeasonOver(s)) s = applyWeek(f0, s, weekJobs(f0, s).map((j) => ({ ...resultOf({ ...game(0), home: j.home, away: j.away, score: [7, 0] }), tape: emptyTape() })));
    const g = playoffJobs(f0, s, cfg), jobs: GameJob[] = [];
    for (let n = g.next(); ;) {
      if (n.done) return { jobs, season: n.value };
      const j = n.value, film = { ...game(10).film!, teams: { [j.home]: { [pid]: line(10) } } };
      jobs.push(j);
      n = g.next({ ...resultOf({ ...game(10), home: j.home, away: j.away, film }), ...(at(jobs.length) ? {} : { tape: emptyTape() }) });
    }
  };
  it('is watched by the rounds after it, not by the rest of its own, and studied with the season', () => {
    const { jobs, season } = walk(1), first = jobs[0]!, round = (j: GameJob): number => j.week!;
    expect(jobs.length).toBeGreaterThan(2);
    for (const j of jobs) expect(j.shown?.live?.[first.home]?.[first.away]?.[pid], `week ${round(j)}`).toBe(round(j) > round(first) ? 10 : undefined);
    expect(season.tape!.live![first.home]![first.away]![pid]).toBe(10);
    // A game of a later round simmed ahead of his doesn't stand once his is in.
    const last = jobs.at(-1)!, { shown: _s, ...ahead } = last;
    expect(sameGame(last, last, f0)).toBe(true);
    expect(sameGame(ahead, last, f0)).toBe(false);
  });
  it('in the second conference: his own later games and the final have watched it, once', () => {
    const two = generateFranchise(11, { league: { conferences: 2, divisionsPerConference: 2, teamsPerDivision: 2 } }), one = walk(0, two).jobs, half = (one.length - 1) / 2;
    const { jobs, season } = walk(0, two, (n) => n === half + 1), his = jobs[half]!, n = (j: GameJob): number => j.shown?.live?.[his.home]?.[his.away]?.[pid] ?? 0;
    expect(his.week).toBe(jobs[0]!.week);
    expect(jobs.slice(0, half + 1).map(n)).toEqual(Array(half + 1).fill(0));
    expect(jobs.slice(half + 1).map(n)).toEqual(jobs.slice(half + 1).map((j) => (j.week! > his.week! ? 10 : 0)));
    expect(n(jobs.at(-1)!)).toBe(10);
    expect(season.tape!.live![his.home]![his.away]![pid]).toBe(10);
  });
  it('leaves a league nobody plays in alone', () => {
    const { jobs, season } = walk(0);
    expect(jobs.some((j) => 'shown' in j)).toBe(false);
    expect(season.tape!.live).toBeUndefined();
  });
});

describe('the coach’s suggestion', () => {
  it('counts a past season you played once: his staff studied it with the league’s film', () => {
    const st = franchiseOf(w, me), y = st.clock.year, film = { games: 1, plays: { 'base.slants': [10, 5] as [number, number] }, defense: {} };
    const n = (s: typeof st): number => yourCoachOf(s, me, opp)!.beliefs['base.slants']?.[0] ?? 0, was = n(st);
    const played = addLiveFilm(st, me, film, undefined, true), friendly = addLiveFilm(st, me, film);
    expect(n(played) - was).toBeCloseTo(10, 10);
    const later = (s: typeof st): typeof st => ({ ...s, clock: { ...s.clock, year: y + 1 } });
    expect(n(later(played)) - was).toBeCloseTo(0, 10);
    expect(n(later(friendly)) - was).toBeCloseTo(6, 10);
  });
});

describe('inside the game', () => {
  const run = (live: boolean): GameRun => startJob({ franchise: franchiseOf(w, me), game: SMALL.game, coaching: coachingOf(w)!, ...(live ? { live: true } : {}) }, { home: me, away: opp, seed: 5, injuries: [] });
  /** Your first `n` offensive snaps, all the same call; how well they know it before each. */
  const calls = (r: GameRun, n: number): number[] => {
    const play = r.view().staffs![0].staff.book.find((e) => e.program.kind === 'pass')!.program.id, out: number[] = [];
    for (let i = 0; i < 400 && out.length < n && !r.view().done; i++) {
      const p = r.peek();
      if (p?.kind === 'snap' && p.snap.kind === 'scrimmage' && p.snap.offense === 0) {
        out.push(r.knows(0, play)!);
        const logged = r.peek({ team: 0, play });
        expect(logged?.kind).toBe('snap');
        r.step({ team: 0, play });
      } else r.step();
    }
    return out;
  };
  it('they know a play better each time you run it at them; a simmed game goes on as ever', () => {
    const now = calls(run(true), 6);
    for (let i = 1; i < now.length; i++) expect(now[i]!).toBeGreaterThan(now[i - 1]!);
    expect(now[5]).toBeCloseTo(at(DEFAULT_FAMILIARITY.baseKnown + 5 * DEFAULT_WATCHED.faced), 10);
    expect(new Set(calls(run(false), 4)).size).toBe(1);
  });
  it('a game watched to its end is the league’s own, snap for snap', { timeout: 60_000 }, () => {
    const a = run(true), b = run(false);
    while (!a.view().done) a.step();
    while (!b.view().done) b.step();
    expect(a.finish()).toEqual(b.finish());
    expect(filmOf(a.finish().tape).plays).toEqual(b.finish().tape.plays);
  });
});
