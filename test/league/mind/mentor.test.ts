/** Older men teach the young ones at their position (src/league/mind/mentor.ts): who teaches whom, what it adds, what is counted, and who stays on to coach. */
import { describe, expect, it } from 'vitest';
import { careerOf, overall, toggleFollow, type FranchiseState, type Player } from '../../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, newSeason, newWorld, offseason, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { developPlayer, taughtGain } from '../../../src/league/develop';
import { DEFAULT_MENTOR_CONFIG as M, earnedLabel, growing, lessonsOf, pointsGiven, teachingShare, withCoaches, withLessons, type Taught } from '../../../src/league/mind/mentor';
import { configOfSnapshot, snapshotOf } from '../../../src/league/store/season_log';
import { smallFranchise } from '../fixtures';

const w0 = newWorld(smallFranchise(), { adaptive: false }), f0 = w0.franchise, year = f0.clock.year + 1;
const ON: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...M, enabled: true } };
const OFF: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...M, enabled: false } };
const summer = (w: LeagueWorld, cfg: LeagueSimConfig = OFF): LeagueWorld => offseason(w, { ...newSeason(w.franchise), champion: null }, cfg).world;
const team = f0.league.teams[0]!.id;

/** A team's room at one position: these men and nobody else teaching or learning. */
const room = (men: Record<string, Partial<Player>>): FranchiseState => {
  const base = f0.players[f0.rosters[team]!.active[0]!]!, players: Record<string, Player> = {};
  for (const [id, p] of Object.entries(men)) players[id] = { ...base, id, position: 'LB', traits: [], devCurve: 'standard', ...p };
  const none = Object.fromEntries(f0.league.teams.map((t) => [t.id, { ...f0.rosters[t.id]!, active: [] as string[], practice: [] as string[], reserve: [] as string[] }]));
  return { ...f0, players, rosters: { ...none, [team]: { ...none[team]!, active: Object.keys(men) } } };
};
const flat = (v: number): Player['ratings'] => Object.fromEntries(Object.keys(f0.players[f0.rosters[team]!.active[0]!]!.ratings).map((k) => [k, v])) as unknown as Player['ratings'];
const mind = (leadership: number): Player['personality'] => ({ workEthic: 50, composure: 50, leadership, loyalty: 50, ambition: 50 });
const old = (o: Partial<Player> = {}): Partial<Player> => ({ birthYear: year - 31, experience: 8, ratings: flat(80), potential: 80, personality: mind(80), ...o });
const kid = (o: Partial<Player> = {}): Partial<Player> => ({ birthYear: year - 22, experience: 0, ratings: flat(60), potential: 90, personality: mind(50), ...o });

describe('who teaches whom', () => {
  const by = (men: Record<string, Partial<Player>>): Record<string, string> => Object.fromEntries([...lessonsOf(room(men), year)].map(([id, l]) => [id, l.teacher]));

  it('an older, better man at his position teaches a man still growing', () => {
    expect(by({ a: old(), k: kid() })).toEqual({ k: 'a' });
    expect(by({ a: old({ position: 'S' }), k: kid() })).toEqual({});
    expect(by({ a: old({ experience: M.minSeasons - 2 }), k: kid() })).toEqual({});
    expect(by({ a: old({ ratings: flat(55) }), k: kid() })).toEqual({});
    expect(by({ a: old({ birthYear: year - 22 }), k: kid() })).toEqual({});
    expect(by({ a: old({ personality: mind(50) }), k: kid() })).toEqual({});
  });

  it('nobody teaches a man who is done growing or at his ceiling', () => {
    expect(by({ a: old(), k: kid({ birthYear: year - 27 }) })).toEqual({});
    expect(by({ a: old(), k: kid({ potential: 60 }) })).toEqual({});
  });

  it('one teacher each, the one who adds most, and the Mentor label counts', () => {
    expect(by({ a: old(), b: old({ personality: mind(95) }), k: kid() })).toEqual({ k: 'b' });
    expect(by({ a: old({ traits: ['mentor'] }), b: old({ personality: mind(95) }), k: kid() })).toEqual({ k: 'a' });
    expect(teachingShare(50, false)).toBe(0);
    expect(teachingShare(20, true)).toBe(M.label);
    expect(teachingShare(100, true)).toBeCloseTo(M.leadership + M.label, 9);
  });

  it('a practice squad man learns and does not teach; another team teaches nobody here', () => {
    const s = room({ a: old(), k: kid() }), r = s.rosters[team]!;
    expect(lessonsOf({ ...s, rosters: { ...s.rosters, [team]: { ...r, active: ['a'], practice: ['k'] } } }, year).get('k')?.teacher).toBe('a');
    expect(lessonsOf({ ...s, rosters: { ...s.rosters, [team]: { ...r, active: ['k'], practice: ['a'] } } }, year).size).toBe(0);
    const other = f0.league.teams[1]!.id;
    expect(lessonsOf({ ...s, rosters: { ...s.rosters, [team]: { ...r, active: ['k'] }, [other]: { ...s.rosters[other]!, active: ['a'] } } }, year).size).toBe(0);
  });
});

describe('what a lesson adds', () => {
  const pupils = Object.values(f0.players).filter((p) => growing(p, year)).slice(0, 200), share = teachingShare(90, true);

  it('more growth for a man still growing, never past his ceiling, and none for one who is done', () => {
    let more = 0;
    for (const p of pupils) {
      const g = taughtGain(p, year, 5, share), plain = developPlayer(p, year, 5), taught = developPlayer(p, year, 5, undefined, undefined, undefined, undefined, share);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(overall(taught)).toBeGreaterThanOrEqual(overall(plain));
      expect(overall(taught)).toBeLessThanOrEqual(Math.max(p.potential, overall(p)) + 1);
      if (g > 0) more++;
    }
    expect(more).toBeGreaterThan(pupils.length / 2);
    for (const p of Object.values(f0.players).filter((q) => !growing(q, year)).slice(0, 100)) if (p.potential <= overall(p)) expect(developPlayer(p, year, 5, undefined, undefined, undefined, undefined, share)).toEqual(developPlayer(p, year, 5));
  });

  it('what is counted is what shows in his overall, on average', () => {
    const real = pupils.reduce((a, p) => a + overall(developPlayer(p, year, 5, undefined, undefined, undefined, undefined, share)) - overall(developPlayer(p, year, 5)), 0) / pupils.length;
    const said = pupils.reduce((a, p) => a + taughtGain(p, year, 5, share), 0) / pupils.length;
    expect(Math.abs(real - said)).toBeLessThan(0.1);
  });
});

describe('what he has given, and the job after', () => {
  const s = room({ a: old(), k: kid(), j: kid() }), gave: Taught = { a: [['k', 'K', 2, 25, 0], ['j', 'J', 1, 10, 0]] };

  it('adds up by pupil; a lesson that came to nothing is not claimed', () => {
    const t = withLessons({}, s.players, lessonsOf(s, year), new Map([['k', 0.42], ['j', 0.01]]), year);
    expect(t['a']!.map((r) => [r[0], r[2], r[3], r[4]])).toEqual([['k', 1, 4, year]]);
    const u = withLessons(t, s.players, lessonsOf(s, year), new Map([['k', 0.6]]), year + 1);
    expect(u['a']!.map((r) => [r[0], r[2], r[3], r[4]])).toEqual([['k', 2, 10, year + 1]]);
    expect(pointsGiven(u['a'])).toBeCloseTo(1, 9);
  });

  it('the Mentor label is earned by points and pupils', () => {
    const three: Taught = { a: [...gave['a']!, ['x', 'X', 1, 5, 0]] };
    expect(earnedLabel(gave, s.players)).toEqual([]);
    expect(earnedLabel(three, s.players)).toEqual(['a']);
    expect(earnedLabel(three, { ...s.players, a: { ...s.players['a']!, traits: ['mentor'] } })).toEqual([]);
  });

  it('a retired man who gave enough coaches his position for a few years, at part of his pace, one to a job', () => {
    const a = s.players['a']!, c = withCoaches({}, [{ player: a, team }], gave, year);
    expect(c[team]).toMatchObject([{ id: 'a', pos: 'LB', since: year, until: year + M.coach.years - 1 }]);
    expect(c[team]![0]!.share).toBeCloseTo(teachingShare(80, false) * M.coach.pace, 9);
    expect(withCoaches({}, [{ player: a, team }], {}, year)).toEqual({});
    expect(withCoaches({}, [{ player: a, team: null }], gave, year)).toEqual({});
    // A lesser teacher does not take his job; a better one does.
    const lesser = { ...a, id: 'b', personality: mind(60) }, better = { ...a, id: 'b', personality: mind(99) }, both: Taught = { ...gave, b: gave['a']! };
    expect(withCoaches(c, [{ player: lesser, team }], both, year + 1)[team]!.map((x) => x.id)).toEqual(['a']);
    expect(withCoaches(c, [{ player: better, team }], both, year + 1)[team]!.map((x) => x.id)).toEqual(['b']);
    // He teaches in exactly `years` offseasons, then he is gone.
    const alone = room({ k: kid() }), teaches = (y: number): boolean => lessonsOf({ ...alone, players: { k: { ...alone.players['k']!, birthYear: y - 22 } } }, y, c).get('k')?.coach === true;
    expect([1, M.coach.years, M.coach.years + 1].map((n) => teaches(year + n))).toEqual([true, true, false]);
    expect(withCoaches(c, [], {}, year + M.coach.years)).toEqual({});
  });
});

describe('in a league', () => {
  it('off changes nothing and writes nothing', () => {
    const plain = summer(w0);
    expect('taught' in plain || 'coaches' in plain).toBe(false);
  });

  it('on: young men come out ahead, and the book says who taught them; ten summers on there are coaches', () => {
    const on = summer(w0, ON), off = summer(w0), pupils = Object.values(on.taught!).flat();
    expect(pupils.length).toBeGreaterThan(5);
    for (const [id] of pupils) if (on.franchise.players[id] && off.franchise.players[id]) expect(overall(on.franchise.players[id]!)).toBeGreaterThanOrEqual(overall(off.franchise.players[id]!));
    let w = on;
    for (let i = 0; i < 9; i++) w = summer(w, ON);
    const coaches = Object.values(w.coaches!).flat();
    expect(coaches.length).toBeGreaterThan(0);
    for (const c of coaches) { expect(w.franchise.players[c.id]).toBeUndefined(); expect(pointsGiven(w.taught![c.id])).toBeGreaterThanOrEqual(M.coach.points); }
    for (const id of Object.keys(w.taught!)) expect(!!w.franchise.players[id] || [...coaches, ...w.hall].some((c) => c.id === id)).toBe(true);
  });

  it('a teacher you follow takes his pupils and his new job into his story', () => {
    const w1 = summer(w0, ON), id = Object.keys(w1.taught!).find((x) => w1.franchise.players[x] && w1.franchise.league.teams.some((t) => w1.franchise.rosters[t.id]!.active.includes(x)))!;
    const w: LeagueWorld = { ...w1, franchise: toggleFollow(w1.franchise, id), taught: { ...w1.taught!, [id]: [['x', 'Sam Hill', 3, 99, 2030]] }, unsigned: { [id]: 99 } };
    let next = summer(w, ON);
    const e = next.kept!.find((x) => x.id === id)!, first = pointsGiven(next.taught![id]);
    expect(next.taught![id]!.some((r) => r[1] === 'Sam Hill')).toBe(true);
    expect(e.coach).toBeDefined();
    // What he teaches as a coach is added to it, and it is still there once the job is over.
    const coached: number[] = [];
    for (let i = 0; i <= M.coach.years; i++) { next = summer(next, ON); coached.push(pointsGiven(next.taught![id])); }
    expect(Object.values(next.coaches!).flat().some((c) => c.id === id)).toBe(false);
    expect(coached.at(-1)!).toBeGreaterThanOrEqual(first);
    expect(next.kept!.find((x) => x.id === id)!.coach).toBe(e.coach);
    expect(careerOf(w.franchise).follow).toEqual([id]);
  });

  it('a season snapshot says so only when it is on', () => {
    expect(snapshotOf(w0, OFF, team).config.mentor!.enabled).toBe(false);
    // A config that doesn't say plays by the default, and the snapshot states it only when that is on.
    expect(snapshotOf(w0, DEFAULT_LEAGUE_SIM_CONFIG, team).config.mentor?.enabled ?? false).toBe(M.enabled);
    expect(configOfSnapshot(snapshotOf(w0, ON, team)).mentor).toEqual(ON.mentor);
  });
});
