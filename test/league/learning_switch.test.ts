import { describe, expect, it } from 'vitest';
import { afterSeason, coachingOf, newWorld, pendingJobs, playJob, resumeYear, ruledOf, staffsOf, startYear, withResults, type LeagueSeason, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, type AdaptState } from '../../src/league/adapt/learn';
import { sideOfDecision } from '../../src/league/adapt/speed';
import { DEFAULT_LEARNING, LEARNING_PARTS, fullLearning, learningOf, newLearning, trimLearning, type LeagueLearning } from '../../src/league/learning/config';
import { stampLearning } from '../../src/league/learning/stamp';
import { NEW_DECISIONS, adaptInUse, classicTape, learningNow, withWorkedOut, type LearningState } from '../../src/league/learning/state';
import { applySandbox, sandboxOf, tidySandbox } from '../../src/league/sandbox';
import { franchiseOf, leagueOf, worldOf } from '../../src/league/saved';
import { decodeSnapshot, encodeSnapshot } from '../../src/league/store/snapcodec';
import { snapshotOf } from '../../src/league/store/season_log';
import { liveStaffOf } from '../../src/game/staff_calls';
import { SMALL as LEAGUE, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';

/** The new way of learning beside classic, and the ways back (src/league/learning, docs/decisions/new_learning.md). */

const SMALL = quickLearn(LEAGUE);
const QUICK = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 6, screen: { ...DEFAULT_ADAPT_CONFIG.invent.screen, snaps: 0 } } };
const fresh = (): LeagueWorld => newWorld(smallFranchise(11), { adaptive: true });
const learnBy = (w: LeagueWorld, learning: LeagueLearning): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), learning });
/** New, with each of its parts switched off: nothing is left of it but which memory is written. */
const BARE: LeagueLearning = { system: 'new', ...Object.fromEntries(LEARNING_PARTS.map((p) => [p, { enabled: false }])) };

const play = (w: LeagueWorld): { w: LeagueWorld; season: LeagueSeason } => {
  let j = startYear(w, SMALL);
  while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  return { w: j.start, season: j.season };
};
/** A season's first week: every game reads the staffs, so this is where a difference shows. */
const week = (w: LeagueWorld): { season: LeagueSeason } => { const j = startYear(w, SMALL); return withResults(j, pendingJobs(j).map((x) => playJob(j.context, x))); };
const rest = (w: LeagueWorld, s: LeagueSeason): LeagueWorld => afterSeason(w, s, ruledOf(w, SMALL), SMALL, undefined, QUICK);
let opened: { w: LeagueWorld; season: LeagueSeason } | null = null;
/** One classic season, played once: every summer below runs on it. */
const first = (): { w: LeagueWorld; season: LeagueSeason } => (opened ??= play(fresh()));

describe('the setting', () => {
  it('a league that says nothing, or says it wrong, is classic, with both sliders at 1', () => {
    expect(learningOf({})).toEqual(DEFAULT_LEARNING);
    expect(DEFAULT_LEARNING).toMatchObject({ system: 'classic', coaches: 1, players: 1, everything: false });
    expect(newLearning({ extra: { sandbox: { learning: { system: 'newest', coaches: 'lots' } } } })).toBeUndefined();
    expect(fullLearning({ coaches: 9, players: -1 })).toMatchObject({ coaches: 2, players: 0 });
  });

  it('only what differs is saved, with the league, and it survives the save', () => {
    expect(tidySandbox({ learning: { system: 'classic', coaches: 1, film: { enabled: true } } })).toEqual({});
    expect(trimLearning({ system: 'new', coaches: 1.5, matrix: { enabled: true }, x: 1 })).toEqual({ system: 'new', coaches: 1.5, matrix: { enabled: true } });
    const w = learnBy(fresh(), { system: 'new', players: 0.5 }), back = worldOf(JSON.parse(JSON.stringify(franchiseOf(w, null))));
    expect(newLearning(back.franchise)).toMatchObject({ system: 'new', coaches: 1, players: 0.5 });
    // Another setting changed after it leaves it alone; set back, nothing is left of it.
    expect(learningOf(applySandbox(w, { ...sandboxOf(w.franchise), speed: { offense: 'fast' } }).franchise).system).toBe('new');
    expect(sandboxOf(learnBy(w, {}).franchise)).toEqual({});
  });

  it('a season says what it was learned by, from which week', () => {
    const at = (l: LeagueLearning): LeagueWorld['franchise'] => learnBy(fresh(), l).franchise, s0 = { week: 0, champion: null };
    expect(stampLearning(s0, at({}))).toBe(s0);
    expect(stampLearning(s0, at({ coaches: 2 }))).toBe(s0);
    const s1 = stampLearning(s0, at({ system: 'new', coaches: 0.5 }));
    expect(s1).toMatchObject({ learning: [[1, 'new', 0.5, 1]] });
    expect(stampLearning(s1, at({}))).toEqual(s0);
    expect(stampLearning({ ...s1, week: 3 }, at({}))).toMatchObject({ learning: [[1, 'new', 0.5, 1], [4, 'classic', 1, 1]] });
    const over = { ...s1, champion: 'x' };
    expect(stampLearning(over, at({}))).toBe(over);
  });
});

describe('what new turns on', () => {
  it('every part but the five that missed their bar, and a league can still ask for those', () => {
    const off = LEARNING_PARTS.filter((p) => !fullLearning({ system: 'new' })[p].enabled);
    expect([...off].sort()).toEqual(['borrow', 'defenses', 'fade', 'matrix', 'personnel']);
    const asks: LeagueLearning = { system: 'new', fade: { enabled: true } };
    expect(trimLearning(asks)).toEqual(asks);
    expect(newLearning(learnBy(fresh(), asks).franchise)!.fade.enabled).toBe(true);
    // Every matchup is the matrix's.
    expect(fullLearning({ system: 'new', everything: true }).matrix.enabled).toBe(true);
    expect(fullLearning({ system: 'new', everything: true, matrix: { enabled: false } }).matrix.enabled).toBe(false);
  });
  it('borrowing, fading and personnel, asked for, reach a league\'s games', () => {
    const w = learnBy(rest(learnBy(first().w, { system: 'new' }), first().season), { system: 'new', borrow: { enabled: true }, fade: { enabled: true }, personnel: { enabled: true } }), j = startYear(w, SMALL), r = playJob(j.context, pendingJobs(j)[0]!);
    const men = Object.entries(r.tape.decisions ?? {}).filter(([k]) => k.startsWith('pkgmen@'));
    expect(men.length).toBeGreaterThan(0);
    // Every snap its package was learned on, by receivers as ever, is there by the men too.
    const snaps = (d: string): number => Object.entries(r.tape.decisions ?? {}).filter(([k]) => k.startsWith(d)).reduce((n, [, l]) => n + l[0], 0);
    expect(snaps('pkgmen@')).toBe(snaps('pkg@'));
  });
});

describe('classic', () => {
  it('carries nothing of the new system: no memory, nothing in its games', () => {
    const p = first(), after = rest(p.w, p.season);
    expect('adaptNew' in after).toBe(false);
    expect(learningNow(after)).toBeUndefined();
    const c = coachingOf(after, ruledOf(after, SMALL).game)!;
    expect('learning' in c).toBe(false);
    expect(Object.values(after.adapt!.staffs).some((s) => 'learning' in s)).toBe(false);
    expect(p.season.learning).toBeUndefined();
    expect(classicTape(p.season.tape)).toBe(p.season.tape);
  });
});

describe('new', () => {
  it('with every part off it is classic, through a summer and the games after it', () => {
    const p = first(), classic = rest(p.w, p.season), bare = rest(learnBy(p.w, BARE), p.season);
    expect(bare.adaptNew).toEqual(classic.adapt);
    const a = week(classic), b = week(learnBy(bare, BARE));
    expect(b.season.games).toEqual(a.season.games);
    expect(b.season.tape).toEqual(a.season.tape);
    expect(b.season.learning).toEqual([[1, 'new', 1, 1]]);
  });

  it('reaches a game wherever it is played: a worker gets it with the coaching', () => {
    const w = learnBy(first().w, { system: 'new', coaches: 0.5 }), j = startYear(w, SMALL), job = pendingJobs(j)[0]!;
    const sent = structuredClone(j.context);
    expect(sent.coaching!.learning!.config).toMatchObject({ system: 'new', coaches: 0.5 });
    expect(Object.values(sent.coaching!.learning!.plays).every((f) => /^\d-\d-\d$/.test(f.group))).toBe(true);
    expect(playJob(sent, job)).toEqual(playJob(j.context, job));
    // Both staffs of a simmed game carry it, and so does the staff you play against.
    for (const g of staffsOf(sent.coaching, job.home, job.away, sent.film)!) expect(g.staff.learning?.config.coaches).toBe(0.5);
    expect(liveStaffOf(franchiseOf(w, job.home), job.home, job.away)!.staff.learning?.config.coaches).toBe(0.5);
    expect('learning' in liveStaffOf(franchiseOf(first().w, job.home), job.home, job.away)!.staff).toBe(false);
  });
});

describe('switching back', () => {
  /** What classic knows from film, whatever it drew up: film of plays from before this summer, calls, decisions, points, mixes, schemes. */
  const knows = (a: AdaptState) => ({
    ep: a.ep, wp: a.wp, mix: a.mix, rulesKey: a.rulesKey,
    staffs: Object.fromEntries(Object.entries(a.staffs).map(([t, s]) => [t, { style: s.style, defense: s.defense, decisions: s.decisions, bodies: s.bodies, beliefs: Object.fromEntries(Object.entries(s.beliefs).filter(([k]) => k.startsWith('base.'))) }])),
  });

  it('classic goes on studying while new makes the calls, and draws up nothing', () => {
    const p = first(), classic = rest(p.w, p.season), on = rest(learnBy(p.w, { system: 'new' }), p.season);
    expect(knows(on.adapt!)).toEqual(knows(classic.adapt!));
    expect(Object.values(on.adapt!.staffs).flatMap((s) => s.book).filter((e) => e.origin === 'invented')).toEqual([]);
    expect(Object.values(on.adaptNew!.staffs).some((s) => 'learning' in s)).toBe(false);
    expect(adaptInUse(on)).toBe(on.adaptNew);
  });

  it('a league switched back plays on classic with that memory', () => {
    const p = first(), on = rest(learnBy(p.w, { system: 'new' }), p.season), off = learnBy(on, {});
    expect(adaptInUse(off)).toBe(off.adapt);
    expect(off.adapt).toEqual(on.adapt);
    // Everything its games are played with is what it would be had the new memory never been there.
    const { adaptNew: _n, ...alone } = off;
    expect(startYear(off, SMALL).context).toEqual(startYear(alone, SMALL).context);
  });

  it('on classic, the summer is classic\'s own, and the new memory studies on by itself', () => {
    const p = first(), plain = rest(p.w, p.season), next = rest({ ...p.w, adaptNew: p.w.adapt! }, p.season);
    expect(next.adapt).toEqual(plain.adapt);
    expect(next.history).toEqual(plain.history);
    expect(knows(next.adaptNew!)).toEqual(knows(plain.adapt!));
    expect(Object.values(next.adaptNew!.staffs).flatMap((s) => s.book).filter((e) => e.origin === 'invented')).toEqual([]);
  });

  it('switched back in mid-season, the rest is played on classic and the season says from when', () => {
    const p = first(), on = rest(learnBy(p.w, { system: 'new' }), p.season), off = learnBy(on, {});
    let j = startYear(on, SMALL);
    j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
    const back = resumeYear(learnBy(j.start, {}), SMALL, j.season);
    expect(back.season.learning).toEqual([[1, 'new', 1, 1], [2, 'classic', 1, 1]]);
    expect(back.context.coaching!.learning).toBeUndefined();
    expect(back.context.coaching!.staffs).toEqual(coachingOf(off)!.staffs);
  });

  it('a season kept to go back to holds both memories', () => {
    const p = first(), on = rest(learnBy(p.w, { system: 'new' }), p.season), snap = JSON.parse(JSON.stringify(snapshotOf(on, SMALL, null))) as ReturnType<typeof snapshotOf>;
    const e = encodeSnapshot(snap, null), y = e.season;
    const back = decodeSnapshot(e.body, { books: e.books, programs: { [y]: e.programs }, blobs: { [y]: e.blobs }, people: { [y]: e.people } });
    expect(back.world.adaptNew).toBeDefined();
    expect(back).toEqual(snap);
  });

  it('what a part works out while you change your league joins it, and takes nothing back', () => {
    const now = first().w.adapt!, done: LearningState = { ...now, mix: { gone: {} }, matrix: { v: 1 } };
    expect(withWorkedOut(now, done)).toEqual({ ...now, matrix: { v: 1 } });
    expect(withWorkedOut(undefined, done)).toBe(done);
    expect(learningNow({ ...learnBy(first().w, { system: 'new' }), adaptNew: done })!.matrix).toEqual({ v: 1 });
  });

  it('film only the new system keeps never reaches classic', () => {
    for (const d of NEW_DECISIONS) expect(sideOfDecision(`${d}@x|y`)).toBe('defense');
    const p = first(), tape = { ...p.season.tape, decisions: { ...p.season.tape.decisions, 'pkgmen@1-1-3-long|nickel': [50, 0, 0, 0, 0, 100] as [number, number, number, number, number, number] } };
    expect(classicTape(tape)).toEqual(p.season.tape);
    const on = rest(learnBy(p.w, { system: 'new' }), { ...p.season, tape });
    expect(Object.values(on.adapt!.staffs).some((s) => Object.keys(s.decisions ?? {}).some((k) => k.startsWith('pkgmen')))).toBe(false);
    expect(Object.values(on.adaptNew!.staffs).every((s) => 'pkgmen@1-1-3-long|nickel' in (s.decisions ?? {}))).toBe(true);
    // Some of the season on new, back on classic before a summer on it.
    expect(rest(p.w, { ...p.season, tape }).adapt).toEqual(rest(p.w, p.season).adapt);
  });
});
