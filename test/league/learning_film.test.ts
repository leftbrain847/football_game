import { describe, expect, it } from 'vitest';
import { afterSeason, coachingOf, newWorld, pendingJobs, playJob, ruledOf, startYear, staffsOf, withResults, type LeagueSeason, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, staffBefore, studyFilm } from '../../src/league/adapt/learn';
import { NORMAL_RATES } from '../../src/league/adapt/speed';
import { DEFAULT_FAMILIARITY, familiarity, offenseView, type TeamStaff } from '../../src/league/adapt/staff';
import { fullLearning } from '../../src/league/learning/config';
import { copyProof, filmKey, mergeOwn, metBy, ownCamera, teamTape, weightsAt, type OwnTape } from '../../src/league/learning/film';
import type { LearningNow } from '../../src/league/learning/state';
import { filmOf, tapeOf } from '../../src/league/myseason';
import { addTapeLine, emptyTape, type Tape, type TapeLine } from '../../src/league/match';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { SMALL as LEAGUE, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';

/** Each team's own film and the coaches slider (src/league/learning/film.ts, docs/decisions/new_learning.md). */

const RULES = {}, NEWER = { ruleset: { downs: 5 } };
const now = (coaches: number, o: Partial<LearningNow> = {}): LearningNow => ({ config: fullLearning({ system: 'new', coaches }), plays: {}, teams: 4, filmKey: filmKey(RULES), ...o });
const line = (epa: number): TapeLine => [1, 4, 0, 0, 0, epa];
/** One game: `n` snaps of `play` by `ball` against `against`, all met by one call. */
function game(ball: string, against: string, play: string, n: number, epa = 10, engine: unknown = RULES): Tape {
  const t = emptyTape(), cam = ownCamera(ball, against, engine);
  t.own = cam.tape;
  for (let i = 0; i < n; i++) for (const [kind, key] of [['plays', play], ['sits', `${play}@e10`], ['matchups', `zone+0|${play}`], ['defSits', 'zone+0@e10']] as const) { addTapeLine(t[kind], key, line(epa)); cam.snap(ball, kind, key, line(epa)); }
  return t;
}
const merge = (...ts: Tape[]): Tape => ts.reduce((a, b) => {
  const out: Tape = { ...emptyTape(), own: mergeOwn(a.own, b.own) };
  for (const x of [a, b]) for (const kind of ['plays', 'sits', 'matchups', 'defSits'] as const) for (const [k, l] of Object.entries(x[kind])) addTapeLine(out[kind], k, l);
  return out;
});
/** A runs `a` at B, B runs `b` at A, C runs `c` at D: A's own snaps, the other side of its game, and a game it wasn't in. */
const WEEK = merge(game('A', 'B', 'a', 30), game('B', 'A', 'b', 20), game('C', 'D', 'c', 40));
const snapsOf = (t: Tape, kind: 'plays' | 'matchups', k: string): number => t[kind][k]?.[0] ?? 0;
const at = (c: number, film = WEEK, o: Partial<LearningNow> = {}, stale = NORMAL_RATES): ReturnType<typeof teamTape> => teamTape(film, 'A', now(c, o), stale);
const staff = (o: Partial<TeamStaff> = {}): TeamStaff => ({ teamId: 'A', style: { runLean: 0, trust: 1, curiosity: 1, copycat: 1 }, book: [], beliefs: {}, defense: {}, ...o });

describe('the coaches slider', () => {
  it('0 is its own side alone, 1 both sides of its games, 2 every game', () => {
    const plays = (c: number): number[] => ['a', 'b', 'c'].map((p) => snapsOf(at(c), 'plays', p));
    expect(plays(0)).toEqual([30, 0, 0]);
    expect(plays(0.5)).toEqual([30, 10, 0]);
    expect(plays(1)).toEqual([30, 20, 0]);
    expect(plays(2)).toEqual([30, 20, 40]);
    // Its defense's own side is the calls it made: what B's plays did to them.
    const calls = (c: number): number[] => ['a', 'b', 'c'].map((p) => snapsOf(at(c), 'matchups', `zone+0|${p}`));
    expect(calls(0)).toEqual([0, 20, 0]);
    expect(calls(1)).toEqual([30, 20, 0]);
    expect(calls(2)).toEqual([30, 20, 40]);
  });

  it('at 2 it is the league\'s tape, line for line', () => {
    const t = at(2);
    for (const kind of ['plays', 'sits', 'matchups', 'defSits'] as const) for (const [k, l] of Object.entries(WEEK[kind])) { expect(t[kind][k]![0], k).toBeCloseTo(l[0], 9); expect(t[kind][k]![5], k).toBeCloseTo(l[5], 9); }
  });

  it('between 1 and 2 other teams\' games come in by feel, whatever the league\'s size', () => {
    expect(weightsAt(1, 16)).toEqual({ near: 1, far: 0 });
    expect(weightsAt(2, 16)).toEqual({ near: 1, far: 1 });
    // 32 teams: 1.5 is four times the film of 1.0 (its own 1, plus 15 other games at a fifth: 1 + 15 / 5).
    for (const [games, times] of [[16, 4], [4, 2]] as const) expect(1 + (games - 1) * weightsAt(1.5, games).far).toBeCloseTo(times, 9);
    expect(weightsAt(1.1, 16).far).toBeLessThan(0.05);
  });

  it('under 1 its offense and its defense each count their own side of a matchup whole', () => {
    const st = staffBefore(staff({ learning: now(0) }), WEEK, 'B');
    expect(st.defense['zone+0|b']![0]).toBe(20);
    expect(st.defense['zone+0|a']).toBeUndefined();
    expect(offenseView(st).defense['zone+0|a']![0]).toBe(30);
    expect(offenseView(st).defense['zone+0|b']).toBeUndefined();
    expect(staffBefore(staff({ learning: now(1) }), WEEK, 'B').callFilm).toBeUndefined();
  });
});

describe('how well a defense knows a play', () => {
  const knows = (c: number, pid: string, film: Tape = WEEK, them = 'D'): number => familiarity(staffBefore(staff({ learning: now(c) }), film, them), pid, 32);
  it('is counted in its own snaps: 30 times faced is not 2% known', () => {
    const film = game('B', 'A', 'b', 30);
    for (const c of [0, 1, 2]) expect(knows(c, 'b', film)).toBeCloseTo(30 / (30 + DEFAULT_FAMILIARITY.halfSnaps), 9);
    // Classic shares the same film out over the league.
    expect(familiarity(staffBefore(staff(), film, 'D'), 'b', 32)).toBeLessThan(0.03);
  });

  it('it scouts what the next opponent has run, at every setting, and nobody else', () => {
    for (const c of [0, 1]) { expect(knows(c, 'c', WEEK, 'C')).toBeCloseTo(40 / 80, 9); expect(knows(c, 'c', WEEK, 'D')).toBe(0); }
  });

  it('games a person plays still teach the defense that faced them, once', () => {
    // As the season takes it from the game he played (src/league/myseason/played.ts).
    const film = tapeOf({ home: 'B', away: 'A', film: filmOf({ ...game('B', 'A', 'b', 10), teams: { B: { b: [10, 40, 0, 0, 0, 100] } } }) });
    expect(film.live).toEqual({ B: { A: { b: 10 } } });
    expect(at(0, film).seen).toEqual({ b: 10 });
    // Two snaps' worth each, as in classic, one of them already on its own film; scouted, one each.
    expect(knows(1, 'b', film)).toBeCloseTo(20 / 60, 9);
    expect(familiarity(staffBefore(staff({ teamId: 'D', learning: now(1) }), film, 'B'), 'b', 4)).toBeCloseTo(10 / 50, 9);
  });

  it('a staff that comes from classic brings what it knew, on its own scale, and it fades over the summer', () => {
    const st = staff({ beliefs: { b: [320, 0], 'b@e10': [100, 0] }, learning: now(1, { teams: 32 }) });
    expect(staffBefore(st, emptyTape(), 'B').seen).toEqual({ b: 10 });
    const after = studyFilm(1, 2030, st, game('B', 'A', 'b', 30), DEFAULT_ADAPT_CONFIG.keep);
    expect(after.seen!['b']).toBeCloseTo(35, 1);
    // Years on classic teach it too, one team's share of the league's film, and fade what it knew.
    const away: Tape = { ...emptyTape(), plays: { c: [40, 0, 0, 0, 0, 0] }, teams: { A: {}, B: {}, C: { c: [40, 0, 0, 0, 0, 0] }, D: {} } };
    expect(studyFilm(1, 2031, staff({ seen: { b: 30 } }), away, 0.5).seen).toEqual({ b: 15, c: 10 });
    expect('seen' in studyFilm(1, 2031, staff(), away, 0.5)).toBe(false);
  });
});

describe('rules changed in mid-season', () => {
  const film = merge(game('A', 'B', 'a', 30), game('A', 'B', 'a', 10, 50, NEWER)), after = { filmKey: filmKey(NEWER) }, left = DEFAULT_ADAPT_CONFIG.keepOnRuleChange;
  it('film from before the change counts as little as it will next summer; none is lost when nothing changed', () => {
    expect(snapsOf(at(1, film, after, { offense: left, defense: left }), 'plays', 'a')).toBeCloseTo(30 * left + 10, 9);
    expect(staffBefore(staff({ learning: now(1, after) }), film, 'B').beliefs['a']![0]).toBeCloseTo(30 * left + 10, 9);
    expect(snapsOf(at(1, game('A', 'B', 'a', 30)), 'plays', 'a')).toBe(30);
  });

  it('what a staff remembers from the years before counts as little, too; a side at speed Off forgets nothing', () => {
    const had = staff({ beliefs: { a: [100, 40] }, defense: { 'zone+0|a': [100, 40] }, seen: { a: 100 }, learning: now(1, { ...after, oldRules: true }) });
    expect(staffBefore(had, emptyTape(), 'B')).toMatchObject({ beliefs: { a: [100 * left, 40 * left] }, seen: { a: 100 * left } });
    const off = staffBefore(had, film, 'B', { offense: 0, defense: 0 });
    expect(off.beliefs).toEqual(had.beliefs);
    expect(off.defense).toEqual(had.defense);
    expect(off.seen).toEqual(had.seen);
    // Nor does a defense at Off, whatever its offense forgets.
    const { seen: _s, ...fromClassic } = had;
    expect(staffBefore(fromClassic, emptyTape(), 'B', { offense: 1, defense: 0 }).seen).toEqual({ a: 100 / 4 });
  });

  it('a clock change makes no film old', () => {
    expect(filmKey({ clock: { quarterSeconds: 300 } })).toBe(filmKey({}));
    expect(filmKey(NEWER)).not.toBe(filmKey({}));
  });
});

describe('copying', () => {
  it('up to 1 a staff needs a play to have been run at it; at 2 classic\'s proof', () => {
    expect(copyProof(1, 16, 64)).toBe(6);
    expect(copyProof(2, 16, 64)).toBe(64);
    expect([...metBy(WEEK, 'A', 1)!]).toEqual(['B']);
    expect(metBy(WEEK, 'A', 0)!.size).toBe(0);
    expect(metBy(WEEK, 'A', 1.5)).toBeNull();
    // A season played on classic is everyone's: its plays are marked so, to be held to classic's proof.
    const { own: _o, ...classic } = WEEK;
    expect(at(1, classic).shared).toEqual({ a: 30, b: 20, c: 40 });
    expect(at(1).shared).toBeUndefined();
    expect(metBy(classic, 'A', 1)).toBeNull();
  });
});

describe('in a league', () => {
  const SMALL = quickLearn(LEAGUE), QUICK = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 0 } };
  const learnBy = (w: LeagueWorld, learning: object): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), learning });
  const w0 = learnBy(newWorld(smallFranchise(11), { adaptive: true }), { system: 'new' });
  let done: { w: LeagueWorld; season: LeagueSeason } | null = null;
  const played = (): { w: LeagueWorld; season: LeagueSeason } => {
    if (done) return done;
    let j = startYear(w0, SMALL);
    while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
    return (done = { w: j.start, season: j.season });
  };

  it('every line the league\'s tape has is on exactly one team\'s film with the ball, and one\'s without', () => {
    const { season } = played(), own = season.tape.own!, teams = Object.values(own)[0]!;
    expect(Object.keys(own)).toEqual([filmKey(ruledOf(w0, SMALL).game.engine)]);
    for (const half of ['ball', 'without'] as const) for (const kind of ['plays', 'sits', 'carriers', 'matchups', 'defSits', 'decisions'] as const) {
      const sum: Record<string, [number, number]> = {};
      for (const f of Object.values(teams)) for (const [k, l] of Object.entries(f[half][kind])) { const c = (sum[k] ??= [0, 0]); c[0] += l[0]; c[1] += l[1]; }
      expect(sum, `${half} ${kind}`).toEqual(Object.fromEntries(Object.entries(season.tape[kind]!).map(([k, l]) => [k, [l[0], l[5]]])));
    }
    for (const [t, f] of Object.entries(teams)) expect(f.games).toBe(season.games.filter((g) => g.home === t || g.away === t).length);
  });

  it('a game you play leaves the film a simmed one does, less who carried it and the decisions', () => {
    const { w } = played(), j = startYear(w, SMALL), r = playJob(j.context, pendingJobs(j)[0]!), took = tapeOf({ home: r.home, away: r.away, film: filmOf(r.tape) });
    const third = Object.keys(w.adapt!.staffs).find((t) => t !== r.home && t !== r.away)!, studied = teamTape(took, third, now(1, { filmKey: Object.keys(r.tape.own!)[0]! }), NORMAL_RATES);
    expect(studied.plays).toEqual({});
    expect(studied.seen).toEqual({});
    for (const t of [r.home, r.away]) for (const half of ['ball', 'without'] as const) {
      const was = Object.values(r.tape.own!)[0]![t]![half];
      expect(Object.values(took.own!)[0]![t]![half]).toEqual({ ...was, carriers: {}, decisions: {} });
    }
  });

  it('a play shown partly on classic and partly on the new system is proven by all of it', () => {
    const { w } = played(), a = w.adapt!, [t, other] = Object.keys(a.staffs) as [string, string], year = w.franchise.clock.year + 1, P = 'x.new', cfg = { ...QUICK, copy: { ...QUICK.copy, minProof: 64, proofShare: 0 } };
    const program = { ...Object.values(a.lore).find((l) => l.program.kind === 'pass' && l.program.pass!.depth === 'short')!.program, id: P, name: 'New' };
    const staffs = Object.fromEntries(Object.entries(a.staffs).map(([id, s]) => [id, { ...s, style: { ...s.style, copycat: 1, trust: 1 }, learning: undefined }]));
    const copied = (classicWeeks: number, ownWeeks: number): boolean => {
      const film = merge(game(other, t, 'base.none', 1), game(other, 'Z', P, ownWeeks, 300)), all = classicWeeks + ownWeeks;
      const tape: Tape = { ...film, plays: { ...film.plays, [P]: [all, 0, 0, 0, 0, 300 * all] }, teams: { [other]: { [P]: [all, 0, 0, 0, 0, 300 * all] } } };
      const r = adaptOffseason(w.franchise, { ...a, staffs, lore: { ...a.lore, [P]: { ...Object.values(a.lore)[0]!, program } } }, tape, year, w.rules, SMALL.game, cfg, { learning: now(2, { teams: 8 }), teams: [t] });
      return r.adapt.staffs[t]!.book.some((e) => e.program.id === P);
    };
    expect(copied(40, 40)).toBe(true);
    expect(copied(20, 20)).toBe(false);
  });

  it('two staffs come out of a season knowing different things, and the record keeps none of the film', () => {
    const { w, season } = played(), next = afterSeason(w, season, ruledOf(w, SMALL), SMALL, undefined, QUICK), staffs = Object.values(next.adaptNew!.staffs);
    expect(staffs.every((s) => s.seen && Object.keys(s.seen).length > 0)).toBe(true);
    expect(new Set(staffs.map((s) => JSON.stringify(Object.entries(s.defense).map(([k, b]) => [k, b[0]]).sort()))).size).toBe(staffs.length);
    expect('own' in next.history.at(-1)!.tape).toBe(false);
    // And classic's memory of the same season has every game.
    expect(Object.values(next.adapt!.staffs).some((s) => 'seen' in s)).toBe(false);
    const [a] = staffsOf(coachingOf(next, ruledOf(next, SMALL).game), season.games[0]!.home, season.games[0]!.away)!;
    expect(a.staff.learning!.oldRules).toBeUndefined();
    expect(a.staff.seen).toBeDefined();
  });

  it('a season played on classic is not lost on a league that comes to the new system after it', () => {
    const { w, season } = played(), { own: _o, ...tape } = season.tape, [t] = Object.keys(w.adapt!.staffs) as [string];
    const seen = teamTape(tape, t, now(1), NORMAL_RATES);
    expect(Object.fromEntries(Object.entries(seen.plays).map(([k, l]) => [k, l[0]]))).toEqual(Object.fromEntries(Object.entries(tape.plays).map(([k, l]) => [k, l[0]])));
  });
});
