import { describe, expect, it } from 'vitest';
import type { CustomRule } from '../../../engine/src';
import { afterSeason, coachingOf, newWorld, pendingJobs, playJob, ruledOf, setRules, startYear, withResults, type LeagueSeason, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { DEFAULT_ADAPT_CONFIG, staffBefore } from '../../../src/league/adapt/learn';
import { emptyTape } from '../../../src/league/match';
import { handleSim, newSimWorker, type SimRequest } from '../../../src/league/remote';
import { changeDue } from '../../../src/league/learning/change';
import { newLearning, type LeagueLearning } from '../../../src/league/learning/config';
import { learningNow, withLearning } from '../../../src/league/learning/state';
import { believed, putRight } from '../../../src/league/learning/trial_film';
import { applySandbox, sandboxOf, standardDist, type SandboxSettings } from '../../../src/league/sandbox';
import { isAsk, type PracticeSnap } from '../../../src/league/trait_practice';
import { practiceDue, practicing, withSeasonStart } from '../../../src/league/world';
import { SMALL as LEAGUE, smallFranchise } from '../fixtures';
import { quickLearn } from '../quick_learn';

/** A new or changed league tries itself out before its first game (src/league/learning/trial.ts). */

const SMALL: LeagueSimConfig = { ...quickLearn(LEAGUE), trial: { games: 8, perTeam: 1 } };
/** The trial alone: the matrix and new plays have tests of their own. */
const NEW: LeagueLearning = { system: 'new', matrix: { enabled: false } };
const set = (w: LeagueWorld, s: SandboxSettings): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), ...s });
const classic = (): LeagueWorld => newWorld(smallFranchise(11), { adaptive: true });
const fresh = (s: SandboxSettings = {}): LeagueWorld => set(classic(), { learning: NEW, ...s });
const due = (w: LeagueWorld): boolean => changeDue(w, newLearning(w.franchise)!);
/** Two points for a run of five yards: runs are worth more, and nobody is told. */
const RUNS_PAY: CustomRule = { when: [{ id: 'run' }, { id: 'gainAtLeast', n: 5 }], then: { id: 'offensePoints', n: 2 } };
const before = (w: LeagueWorld, team: string) => { const c = coachingOf(w, ruledOf(w, SMALL).game)!; return staffBefore(withLearning(c.staffs[team]!, c.learning), emptyTape()); };

let tried: LeagueWorld | null = null;
const first = (): LeagueWorld => (tried ??= withSeasonStart(fresh(), SMALL));

describe('when a league tries itself out', () => {
  it('as it starts, once', () => {
    expect(due(fresh())).toBe(true);
    expect(practiceDue(first(), SMALL)).toBe(false);
    expect(withSeasonStart(first(), SMALL)).toEqual(first());
  });

  it('when its rules or its men change, and not for a clock', () => {
    const w = first(), d = standardDist('WR', 'weightLb');
    expect(due(setRules(w, { sport: { series: { downsPerSeries: 3 } } }))).toBe(true);
    expect(due(setRules(w, { clock: { quarterSeconds: 600 } }))).toBe(false);
    const heavy = (lb: number): SandboxSettings => ({ players: { WR: { weightLb: { ...d, median: d.median + lb, p25: d.p25 + lb, p75: d.p75 + lb } } } });
    const apply = (lb: number): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), ...heavy(lb) }, { reshapeNow: true });
    expect(due(apply(5))).toBe(false);
    expect(due(apply(40))).toBe(true);
  });

  it('never in a classic league, one that learns nothing, or with the part off', () => {
    expect(practiceDue(classic(), SMALL)).toBe(false);
    expect(due(fresh({ speed: { offense: 'off', defense: 'off' } }))).toBe(false);
    expect(practiceDue(fresh({ learning: { ...NEW, change: { enabled: false } } }), SMALL)).toBe(false);
  });

  it('a league that comes over from classic with film of its own plays no games for it', () => {
    const w = { ...fresh(), history: [{}] } as unknown as LeagueWorld, after = withSeasonStart(w, SMALL);
    expect(after.adaptNew!.trial).toMatchObject({ games: 0 });
    expect(after.adaptNew!.trial!.film).toBeUndefined();
    expect(due(after)).toBe(false);
    expect(due(setRules(after, { sport: { series: { downsPerSeries: 3 } } }))).toBe(true);
  });
});

describe('what it leaves the staffs', () => {
  it('film of the plays and calls in their own games, none of them counted as a play faced, and nothing of who carried the ball', () => {
    const w = first(), team = w.franchise.league.teams[0]!.id, was = before({ ...w, adaptNew: { ...w.adaptNew!, trial: undefined } } as unknown as LeagueWorld, team), now = before(w, team);
    const snaps = (s: typeof now): number => Object.entries(s.beliefs).filter(([k]) => !k.includes('@')).reduce((a, [, b]) => a + b[0], 0);
    expect(snaps(was)).toBe(0);
    expect(snaps(now)).toBeGreaterThan(20);
    expect(Object.keys(now.defense).some((k) => k.includes('|'))).toBe(true);
    expect(now.seen).toEqual(was.seen);
    expect(w.adapt).toEqual(classic().adapt);
    for (const teams of Object.values(w.adaptNew!.trial!.film!)) for (const f of Object.values(teams)) expect([f.ball.carriers, f.without.carriers]).toEqual([{}, {}]);
  });

  it('its games are film for one season: then they are in what every staff knows', { timeout: 240_000 }, () => {
    const play = (x: LeagueWorld): { w: LeagueWorld; season: LeagueSeason } => { let j = startYear(x, SMALL); while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((y) => playJob(j.context, y))); return { w: j.start, season: j.season }; };
    const quiet = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 0 } }, p = play(first());
    const next = (x: LeagueWorld): LeagueWorld => afterSeason(x, p.season, ruledOf(x, SMALL), SMALL, undefined, quiet);
    const on = next(p.w), without = next({ ...p.w, adaptNew: { ...p.w.adaptNew!, trial: { ...p.w.adaptNew!.trial!, film: {} } } });
    expect(on.adaptNew!.trial).toEqual({ ...first().adaptNew!.trial!, film: undefined });
    expect(learningNow(on)!.trial).toBeUndefined();
    const all = (x: LeagueWorld): number => Object.values(x.adaptNew!.staffs).reduce((a, s) => a + Object.values(s.beliefs).reduce((b, v) => b + v[0], 0), 0);
    // Once: every snap in a team's trial games, its own side and the other's, overall and by situation.
    const film = Object.values(first().adaptNew!.trial!.film!).flatMap((t) => Object.values(t)), lines = film.flatMap((f) => [f.ball.plays, f.ball.sits, f.without.plays, f.without.sits]).flatMap((m) => Object.values(m)).reduce((a, l) => a + l[0], 0);
    expect(all(on) - all(without)).toBeGreaterThan(0.97 * lines);
    expect(all(on) - all(without)).toBeLessThan(1.03 * lines);
    expect(practiceDue(on, SMALL)).toBe(false);
  });
});

describe('what a change did', () => {
  it('finds which plays a rule pays for, untold, and puts what was known of them right', { timeout: 240_000 }, () => {
    const w = withSeasonStart(fresh({ houseRules: [RUNS_PAY] }), { ...SMALL, trial: { games: 24 } }), moved = w.adaptNew!.trial!.moved!, all = moved['all'];
    expect(believed(moved['runInside'], all)).toBeGreaterThan(0.1);
    expect(believed(moved['dropback'], all)).toBeLessThan(-0.05);
    const team = w.franchise.league.teams[0]!.id, now = learningNow(w)!, run = Object.keys(now.plays).find((k) => now.plays[k]!.kind === 'runInside')!, pass = Object.keys(now.plays).find((k) => now.plays[k]!.kind === 'dropback')!;
    const knew = { ...w.adaptNew!.staffs[team]!, beliefs: { [run]: [100, 0], [pass]: [100, 0] }, defense: { [`man+0|${run}`]: [100, 0], 'man+0@early-long': [100, 0] } } as Parameters<typeof putRight>[0], right = putRight(knew, now, { offense: 1, defense: 1 });
    expect(now.oldRules).toBe(true);
    expect(right.beliefs[run]![1]).toBeCloseTo(100 * believed(moved['runInside'], all), 6);
    expect(right.beliefs[pass]![1]).toBeLessThan(0);
    expect(right.defense[`man+0|${run}`]![1]).toBe(right.beliefs[run]![1]);
    expect(right.defense['man+0@early-long']).toEqual([100, 0]);
    expect(right.beliefs[run]![0]).toBe(100);
    // Each side at its own speed: one that learns nothing keeps what it has, a slow one goes part of the way.
    const still = putRight(knew, now, { offense: 0, defense: 1 }), slow = putRight(knew, now, { offense: 0.5, defense: 0.5 });
    expect([still.beliefs, still.callFilm, still.defense]).toEqual([knew.beliefs, knew.defense, right.defense]);
    expect(slow.beliefs[run]![1]).toBeCloseTo(right.beliefs[run]![1] / 2, 6);
  });

  it('a second change in one season keeps the first trial\'s film, as film of other rules', { timeout: 120_000 }, () => {
    const cfg = { ...SMALL, trial: { games: 4, perTeam: 1 } }, w = withSeasonStart(fresh(), cfg), twice = withSeasonStart(setRules(w, { sport: { series: { downsPerSeries: 3 } } }), cfg);
    const [one, two] = [w, twice].map((x) => x.adaptNew!.trial!);
    expect(Object.keys(two!.film!).length).toBe(2);
    expect(two!.film).toMatchObject(one!.film!);
  });

  it('a new league under the standard rules has nothing to compare with', () => {
    expect(first().adaptNew!.trial!.moved).toBeUndefined();
  });

  it('luck is not believed', () => {
    expect(believed([100, 5, 200], [1000, 0, 2000])).toBe(0);
    expect(believed([1000, 300, 290], [4000, 0, 4000])).toBeGreaterThan(0.29);
    expect(believed(undefined, [10, 0, 1])).toBe(0);
    // Two snaps the change left alone, in a league where most snaps move.
    expect(believed([2, 0, 0], [1000, 500, 1500])).toBe(0);
  });
});

describe('a host with workers', () => {
  it('deals the games out and ends with the same league', { timeout: 240_000 }, () => {
    const start = setRules(fresh(), { sport: { series: { downsPerSeries: 3 } } });
    const cfg = { ...SMALL, trial: { games: 4, perTeam: 1 } }, run = practicing(start, cfg, true);
    let snaps: readonly PracticeSnap[] | undefined, asked = 0;
    for (;;) {
      const r = run.next(snaps);
      snaps = undefined;
      if (r.done) { const plain = practicing(start, cfg); let p = plain.next(); while (!p.done) p = plain.next(); expect(r.value).toEqual(p.value); break; }
      if (!isAsk(r.value)) continue;
      asked++;
      const send = (m: SimRequest, s = newSimWorker()) => handleSim(s, structuredClone(m)), at = send({ type: 'context', key: 1, context: r.value.ctx }).state;
      const got = send({ type: 'teamPractice', id: 1, key: 1, job: r.value.job }, at).reply!;
      if (got.type !== 'teamPractice') throw new Error(JSON.stringify(got));
      snaps = structuredClone(got.snaps);
    }
    expect(asked).toBe(4);
  });
});
