/** Former players who coach (src/league/mind/coaching.ts): what is on their record, who is hired and let go, the football they bring, and what stays as it is. */
import { describe, expect, it } from 'vitest';
import type { Player, PlayerId, TeamId } from '../../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newSeason, newWorld, offseason, ruledOf, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { schemeCounts, schemeOf } from '../../../src/league/adapt/scheme';
import { DEFAULT_CALLER_CONFIG, type Style } from '../../../src/league/adapt/staff';
import { carriedStyle, coachesArrive, coachingYear, DEFAULT_COACHING_CONFIG as K, emptyCoaching, fixedOf, habitsOf, jobNow, markOf, NOTHING_FIXED, schooled, sideOf, withNewCoaches, type CoachingLife, type CoachingYear, type CoachMan, type Stint } from '../../../src/league/mind/coaching';
import { DEFAULT_MENTOR_CONFIG as M, type Coaches, type Taught } from '../../../src/league/mind/mentor';
import { franchiseOf } from '../../../src/league/saved';
import { configOfSnapshot, snapshotOf } from '../../../src/league/store/season_log';
import { handleSim, newSimWorker } from '../../../src/league/remote';
import type { YearJob } from '../../../src/league/runner';
import { teachersOf } from '../../../src/league/mind/passing';
import { drawnYear } from '../../realism/coaching_drawn';
import { smallFranchise } from '../fixtures';
import { quickLearn } from '../quick_learn';

const w0 = newWorld(smallFranchise(), { adaptive: true }), f0 = w0.franchise, teams = f0.league.teams.map((t) => t.id), Y = f0.clock.year;
const styles = Object.fromEntries(teams.map((t) => [t, w0.adapt!.staffs[t]!.style]));
/** A season in which the teams finished in this order, first to last, in wins, points scored and points allowed. */
const finish = (order: readonly TeamId[]): CoachingYear['records'] => Object.fromEntries(order.map((t, i) => [t, { w: 14 - i, l: i, t: 0, pf: 400 - 20 * i, pa: 200 + 20 * i }]));
const [A, B] = [teams[0]!, teams[1]!], last = (t: TeamId): TeamId[] => [...teams.filter((x) => x !== t), t], first = (t: TeamId): TeamId[] => [t, ...teams.filter((x) => x !== t)];
const job = (o: Partial<Stint> & Pick<Stint, 'job' | 'team' | 'from'>): Stint => ({ n: 0, group: 0, side: 0, won: 0, wlt: [0, 0, 0], gave: 0, ...o });
const man = (id: PlayerId, pos: Player['position'], ...jobs: Stint[]): CoachMan => ({ id, name: `Man ${id}`, pos, born: Y - 38, jobs });
/** A position coach with a record of `n` seasons this good (0 to 1). */
const teacher = (id: PlayerId, team: TeamId, pos: Player['position'], good: number, n = 3): { man: CoachMan; coach: Coaches[TeamId][number] } =>
  ({ man: man(id, pos, job({ job: 'position', team, from: Y - n, n, group: good * n, side: good * n, gave: Math.round(10 * n * good * K.mark.full) })), coach: { id, name: `Man ${id}`, pos, share: 0.1, since: Y - n, until: Y + 1 } });
const year = (life: Partial<CoachingLife>, o: Partial<CoachingYear> = {}) => coachingYear({ ...emptyCoaching(), ...life }, { season: Y, year: Y + 1, before: f0, records: finish(teams), taughtBefore: {}, taught: {}, coaches: {}, retired: new Map(), styles, starters: DEFAULT_LEAGUE_SIM_CONFIG.trades.starters, ...o }, K);
const low = { form: { [B]: [[0, 0, 0], [0, 0, 0]] as [number, number, number][] } };

describe('his record as a coach', () => {
  it('a new position coach is on record from his first season, and each season adds what happened in it', () => {
    const coaches: Coaches = { [A]: [{ id: 'p', name: 'Pat Coach', pos: 'WR', share: 0.1, since: Y + 1, until: Y + 4 }] };
    const one = year({}, { coaches }).life;
    expect(one.men['p']).toMatchObject({ name: 'Pat Coach', pos: 'WR', jobs: [{ job: 'position', team: A, from: Y + 1, n: 0 }] });
    const gave: Taught = { p: [['k', 'Kid', 1, 7, Y + 2]] }, two = coachingYear(one, { season: Y + 1, year: Y + 2, before: f0, records: finish(first(A)), taughtBefore: {}, taught: gave, coaches, retired: new Map(), starters: {} }, K).life;
    expect(jobNow(two.men['p']!)).toMatchObject({ n: 1, side: 1, won: 1, wlt: [14, 0, 0], gave: 7 });
  });

  it('the mark is what he taught, his group and his side, by the settings', () => {
    const s = job({ job: 'position', team: A, from: 1, n: 2, group: 2, side: 1, gave: 10 });
    expect(markOf(s, K)).toBeCloseTo((K.mark.taught * Math.min(1, 0.5 / K.mark.full) + K.mark.group * 1 + K.mark.side * 0.5) / (K.mark.taught + K.mark.group + K.mark.side), 9);
    expect(markOf(job({ job: 'position', team: A, from: 1 }), K)).toBe(0);
  });

  it('a kicker is on no side of the ball', () => expect([sideOf('K'), sideOf('WR'), sideOf('S')]).toEqual([null, 'offense', 'defense']));
});

describe('who is hired and let go', () => {
  const good = teacher('g', A, 'WR', 0.9), better = teacher('h', A, 'QB', 1), poor = teacher('b', A, 'WR', 0.2);

  it('a side that stood low for as long as it is judged on hires the best man there is, and he stops coaching his position', () => {
    const y = year({ ...low, men: { g: good.man, h: better.man } }, { records: finish(last(B)), coaches: { [A]: [good.coach, better.coach] } });
    expect(y.life.staff[B]).toEqual({ offense: 'h' });
    expect(y.life.men['h']!.jobs.map((j) => [j.job, j.team, j.end])).toEqual([['position', A, 'moved'], ['offense', B, undefined]]);
    expect(y.coaches[A]!.map((c) => c.id)).toEqual(['g']);
  });

  it('nobody good enough, or too few seasons, or the other side of the ball: the staff goes on as it is', () => {
    const early = teacher('e', A, 'WR', 1, K.seasons.side - 2), back = teacher('s', A, 'S', 1);
    for (const x of [poor, early]) expect(year({ ...low, men: { [x.man.id]: x.man } }, { records: finish(last(B)), coaches: { [A]: [x.coach] } }).life.staff).toEqual({});
    expect(year({ ...low, men: { s: back.man } }, { records: finish(last(B)), coaches: { [A]: [back.coach] } }).life.staff[B]).toEqual({ defense: 's' });
  });

  it('a team that did well, or not badly for long enough, hires nobody', () => {
    expect(year({ men: { g: good.man } }, { records: finish(last(B)), coaches: { [A]: [good.coach] } }).life.staff).toEqual({});
    expect(year({ ...low, men: { g: good.man } }, { records: finish(first(B)), coaches: { [A]: [good.coach] } }).life.staff[B]).toBeUndefined();
  });

  it('a head coach comes from the men who ran a side well, and leaves that job open', () => {
    const n = K.seasons.head, ran = man('c', 'QB', job({ job: 'offense', team: A, from: Y - n, n, side: n * 0.95 }));
    const y = year({ ...low, men: { c: ran, g: good.man }, staff: { [A]: { offense: 'c' } } }, { records: finish([A, ...last(B).slice(1)]), coaches: { [teams[2]!]: [{ ...good.coach }] } });
    expect(y.life.staff[B]!.head).toBe('c');
    expect(y.life.staff[A]?.offense ?? y.life.staff[B]!.offense).toBe('g');
  });

  it('a head coach whose team stood low all his time is let go, and stays on record', () => {
    const n = K.window, boss = man('z', 'LB', job({ job: 'head', team: B, from: Y - n + 1, n: n - 1, wlt: [1, 20, 0] }));
    const y = year({ ...low, men: { z: boss }, staff: { [B]: { head: 'z' } } }, { records: finish(last(B)) });
    expect(y.life.staff[B]).toBeUndefined();
    expect(y.life.men['z']!.jobs.at(-1)).toMatchObject({ to: Y, end: 'let go', n, wlt: [1 + 14 - (teams.length - 1), 20 + teams.length - 1, 0] });
    // Only just hired: he gets his time.
    const fresh = man('z', 'LB', job({ job: 'head', team: B, from: Y }));
    expect(year({ ...low, men: { z: fresh }, staff: { [B]: { head: 'z' } } }, { records: finish(last(B)) }).life.staff[B]).toEqual({ head: 'z' });
  });

  it('he stops at his age, whatever the record', () => {
    const old = { ...man('o', 'QB', job({ job: 'head', team: A, from: Y - 9, n: 9 })), born: Y - K.lastAge };
    const y = year({ men: { o: old }, staff: { [A]: { head: 'o' } } }, { records: finish(first(A)) });
    expect(y.life.men['o']!.jobs.at(-1)).toMatchObject({ to: Y, end: 'age' });
    expect(y.life.staff).toEqual({});
  });

  it('a coach whose years are up can still be hired that summer; else he is done', () => {
    const y = (x: Partial<CoachingLife>) => year({ ...x, men: { h: better.man } }, { records: finish(last(B)), coaches: {} }).life;
    expect(y(low).men['h']!.jobs.map((j) => [j.job, j.end])).toEqual([['position', 'moved'], ['offense', undefined]]);
    expect(y({}).men['h']).toBeUndefined();
  });

  it('a coach from before this was kept is found among the men the league remembers, or his age is taken from when he began', () => {
    const at = { [A]: [better.coach] }, e = { id: 'h', name: 'Man h', pos: 'QB' as const, born: Y - 40, first: Y - 18, last: Y - 4, gp: 200, line: {}, teams: [A] };
    expect(year({}, { coaches: at, retired: new Map([['h', e]]) }).life.men['h']).toMatchObject({ born: Y - 40, entry: e });
    expect(year({}, { coaches: at }).life.men['h']!.born).toBe(better.coach.since - K.startAge);
  });

  it('your own team neither hires nor loses anyone', () => {
    expect(year({ ...low, men: { g: good.man } }, { records: finish(last(B)), coaches: { [A]: [good.coach] }, held: B }).life.staff).toEqual({});
    expect(year({ ...low, men: { g: good.man } }, { records: finish(last(B)), coaches: { [A]: [good.coach] }, held: A }).life.staff).toEqual({});
  });
});

describe('the football he brings', () => {
  const at: Style = { runLean: 0.1, trust: 2, curiosity: 0.5, copycat: 0.4, scheme: 'man' }, his: Style = { runLean: -0.1, trust: 1, curiosity: 1, copycat: 0.8, scheme: 'tampa2' };

  it('is the average of the staffs he was on, season by season', () => {
    const two = schooled(schooled(undefined, at, 'offense'), his, 'offense');
    expect(two[0]).toBe(2);
    habitsOf(at, 'offense').forEach((v, i) => expect(two[i + 1]).toBeCloseTo((v + habitsOf(his, 'offense')[i]!) / 2, 3));
  });

  it('a man moved to the other side of the ball starts over there', () => {
    const back = schooled(schooled(undefined, at, 'defense'), at, 'defense'), now = schooled(back, his, 'offense');
    expect(now).toEqual(schooled(undefined, his, 'offense'));
    expect(Math.abs(carriedStyle(at, now, 'offense', 'offense', K).runLean)).toBeLessThanOrEqual(0.1);
    expect(schooled(now, at, 'defense')).toEqual(schooled(undefined, at, 'defense'));
  });

  it('running a side moves that side part of the way and nothing else', () => {
    const o = carriedStyle(at, schooled(undefined, his, 'offense'), 'offense', 'offense', K);
    expect(o.runLean).toBeCloseTo(0.1 - 0.2 * K.carry.side, 3);
    expect(o.curiosity).toBeCloseTo(0.5 + 0.5 * K.carry.side, 3);
    expect([o.trust, o.copycat, o.scheme, o.schemeMix]).toEqual([2, 0.4, 'man', undefined]);
    const d = carriedStyle(at, schooled(undefined, his, 'defense'), 'defense', 'defense', K), was = schemeOf(at), now = schemeOf(d);
    expect([d.runLean, d.curiosity, d.trust]).toEqual([0.1, 0.5, 2]);
    expect(now.tampa!).toBeGreaterThan(was.tampa ?? 1);
    expect(now.cover1!).toBeLessThan(was.cover1!);
  });

  it('a head coach moves what both sides share too, on the side he knows', () => {
    const h = carriedStyle(at, schooled(undefined, his, 'offense'), 'offense', 'head', K);
    expect(h.trust).toBeCloseTo(2 - K.carry.head, 3);
    expect(h.runLean).toBeCloseTo(0.1 - 0.2 * K.carry.head, 3);
    expect(h.schemeMix).toBeUndefined();
  });

  it('a side whose adaptation is off keeps its football, and so does what a coach dial sets', () => {
    const still = (side: 'offense' | 'defense') => ({ still: { offense: side === 'offense', defense: side === 'defense' }, dials: new Set<string>() });
    for (const j of ['offense', 'head'] as const) expect(carriedStyle(at, schooled(undefined, his, 'offense'), 'offense', j, K, still('offense'))).toEqual(at);
    for (const j of ['defense', 'head'] as const) expect(carriedStyle(at, schooled(undefined, his, 'defense'), 'defense', j, K, still('defense'))).toEqual(at);
    const set = fixedOf({ extra: { sandbox: { coaches: { invent: {} }, speed: { defense: 'off' } } } } as never);
    expect(set).toEqual({ still: { offense: false, defense: true }, dials: new Set(['curiosity']) });
    expect(fixedOf({ extra: {} } as never)).toEqual(NOTHING_FIXED);
    expect(carriedStyle(at, schooled(undefined, his, 'offense'), 'offense', 'offense', K, set).curiosity).toBe(0.5);
  });

  it('only a man new this year moves a staff, and what he changed goes on his record', () => {
    const c = man('c', 'QB', job({ job: 'offense', team: A, from: Y + 1 })), life = { ...emptyCoaching(), men: { c }, staff: { [A]: { offense: 'c' } }, football: { c: schooled(undefined, his, 'offense') } };
    const staffs = { ...w0.adapt!.staffs, [A]: { ...w0.adapt!.staffs[A]!, style: at } }, y = withNewCoaches(staffs, life, Y + 1, K);
    expect(y.staffs[A]!.style.runLean).toBeCloseTo(0.1 - 0.2 * K.carry.side, 3);
    expect(jobNow(y.life.men['c']!)!.brought).toEqual({ runs: -Math.round(20 * K.carry.side) });
    for (const t of teams.slice(1)) expect(y.staffs[t]).toBe(staffs[t]);
    expect(withNewCoaches(staffs, life, Y + 2, K).staffs[A]!.style).toEqual(at);
  });

  it('reaches both learning systems’ memories, and is told of the one making the calls', () => {
    const c = man('c', 'QB', job({ job: 'offense', team: A, from: Y + 1 })), life = { ...emptyCoaching(), men: { c }, staff: { [A]: { offense: 'c' } }, football: { c: schooled(undefined, his, 'offense') } };
    const memory = (runLean: number) => ({ ...w0.adapt!, staffs: { ...w0.adapt!.staffs, [A]: { ...w0.adapt!.staffs[A]!, style: { ...at, runLean } } } });
    const w: LeagueWorld = { ...w0, adapt: memory(0.1), adaptNew: memory(0.05), coaching: life }, on = coachesArrive(w, Y + 1, true, K), classic = coachesArrive(w, Y + 1, false, K);
    expect(on.adapt!.staffs[A]!.style.runLean).toBeCloseTo(0.1 - 0.2 * K.carry.side, 3);
    expect(on.adaptNew!.staffs[A]!.style.runLean).toBeCloseTo(0.05 - 0.15 * K.carry.side, 3);
    expect(jobNow(on.coaching!.men['c']!)!.brought).toEqual({ runs: Math.round(-15 * K.carry.side) });
    expect(jobNow(classic.coaching!.men['c']!)!.brought).toEqual({ runs: Math.round(-20 * K.carry.side) });
    expect('adaptNew' in coachesArrive({ ...w0, coaching: life }, Y + 1, false, K)).toBe(false);
    expect(coachesArrive(w0, Y + 1, false, K)).toBe(w0);
  });
});

describe('in a league', () => {
  const ON: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...M, enabled: true }, coaching: { ...K, enabled: true } }, OFF = { ...ON, coaching: { ...K, enabled: false } };
  const run = (cfg: LeagueSimConfig, n: number, w: LeagueWorld = w0): LeagueWorld => { for (let i = 0; i < n; i++) w = offseason(w, { ...newSeason(w.franchise), champion: null }, cfg).world; return w; };

  it('off, or without teaching, writes nothing', () => {
    expect('coaching' in run(OFF, 1)).toBe(false);
    expect('coaching' in run({ ...ON, mentor: { ...M, enabled: false } }, 1)).toBe(false);
  });

  it('every man on a staff has a job there, is out of the league, and holds one job', () => {
    const w = run(ON, 14), life = w.coaching!, now = Object.values(life.men).filter(jobNow);
    expect(now.length).toBeGreaterThan(0);
    for (const m of now) {
      const j = jobNow(m)!;
      expect(w.franchise.players[m.id]).toBeUndefined();
      expect(m.jobs.filter((x) => x.to === undefined)).toHaveLength(1);
      expect(j.job === 'position' ? w.coaches![j.team]!.some((c) => c.id === m.id) : life.staff[j.team]![j.job] === m.id).toBe(true);
      expect(m.entry?.name).toBe(m.name);
    }
    for (const [t, s] of Object.entries(life.staff)) for (const id of Object.values(s)) expect(jobNow(life.men[id!]!)!.team).toBe(t);
    expect(Object.keys(life.form).sort()).toEqual([...teams].sort());
    // The same league run again is the same.
    expect(run(ON, 14).coaching).toEqual(life);
    
  });

  // Whole years with drawn scores, and lower bars, so that men are hired in a few of them.
  const EASY = quickLearn({ ...ON, coaching: { ...K, enabled: true, window: 1, poor: 0.4, seasons: { side: 1, head: 1 }, bar: { side: 0.2, head: 0.3 } } });
  const years = (cfg: LeagueSimConfig, n: number, w: LeagueWorld): LeagueWorld => { for (let i = 0; i < n; i++) w = drawnYear(w, cfg, 3, A); return w; };

  it('former players come to run sides of the ball, never yours, and their football reaches the staffs', () => {
    const w = years(EASY, 9, w0), life = w.coaching!, jobs = Object.entries(life.staff).flatMap(([t, s]) => Object.entries(s).map(([j, id]) => [t, j, id!] as const));
    expect(jobs.length).toBeGreaterThan(1);
    for (const [t, j, id] of jobs) { expect(t).not.toBe(A); expect(jobNow(life.men[id]!)).toMatchObject({ job: j, team: t }); expect(w.franchise.players[id]).toBeUndefined(); }
    expect(Object.values(life.men).some((m) => m.jobs.some((x) => x.brought))).toBe(true);
    // The summary counts the defenses the staffs lean to once the new men are in.
    expect(w.history.at(-1)!.adapt!.schemes).toEqual(schemeCounts(w.adapt!.staffs, DEFAULT_CALLER_CONFIG));
    // A man who went on to a bigger job is still named to the men he taught.
    const state = franchiseOf(w, A), taught = jobs.flatMap(([, , id]) => (w.taught![id] ?? []).filter((r) => w.franchise.players[r[0]]).map((r) => [id, r[0]] as const));
    expect(taught.length).toBeGreaterThan(0);
    for (const [id, pupil] of taught) expect(teachersOf(state, pupil).map((x) => x.name)).toContain(life.men[id]!.name);
  });

  it('the year a run plays, here or in a worker, leaves your team’s staff alone', () => {
    const h = teacher('h', A, 'QB', 1), cfg = quickLearn({ ...ON, coaching: { ...K, enabled: true } });
    // A league whose teams don't adapt: nothing to practice, the same hiring.
    const w: LeagueWorld = { ...w0, adapt: null, coaches: { [A]: [h.coach] }, coaching: { ...emptyCoaching(), ...low, men: { h: h.man } } };
    const season = { ...newSeason(w.franchise, cfg), champion: A }, ruled = ruledOf(w, cfg), year = (team?: TeamId): LeagueWorld =>
      finishYear({ start: w, season, ruled, cfg, stage: 'offseason', playoffs: null, world: null, ...(team ? { team } : {}) } as unknown as YearJob).world!;
    expect(year().coaching!.staff[B]).toEqual({ offense: 'h' });
    expect(year(B).coaching!.staff[B]).toBeUndefined();
    const r = handleSim(newSimWorker(), { type: 'offseason', id: 1, start: w, season, ruled, cfg, team: B }).reply;
    expect(r?.type === 'offseason' && r.world.coaching!.staff[B]).toBeUndefined();
  });

  it('a season snapshot says so only when it is on, and one that does not is played again without it', () => {
    expect(snapshotOf(w0, ON).config.coaching).toEqual(ON.coaching);
    const { coaching: _c, ...before } = DEFAULT_LEAGUE_SIM_CONFIG;
    expect(configOfSnapshot({ ...snapshotOf(w0, OFF), config: before }).coaching?.enabled ?? false).toBe(false);
  });
});
