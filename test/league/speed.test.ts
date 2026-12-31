import { beforeAll, describe, expect, it } from 'vitest';
import { PLAYOFF_WEEK, afterSeason, coachingOf, finishYear, newSeason, newWorld, pendingJobs, playJob, resumeYear, ruledOf, staffsOf, startGame, startYear, withResults, type LeagueSeason, type LeagueWorld, type Tape } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, mixAfter, mixInSeason, studyFilm, withSeasonFilm } from '../../src/league/adapt/learn';
import { NORMAL_RATES, PLAYOFFS, keepAt, rateAt, ratesOf, sideOfDecision, speedOf, stampSpeed, trimSpeed, type AdaptRates, type LeagueSpeed, type SpeedStamp } from '../../src/league/adapt/speed';
import { familiarity, offenseView, type TeamStaff } from '../../src/league/adapt/staff';
import { evolveSchemes } from '../../src/league/adapt/scheme';
import { addLiveFilm, agedLiveFilm, liveFilmsOf, withLiveFilm } from '../../src/league/livefilm';
import { learnedAt } from '../../src/league/season';
import { traitsAt } from '../../src/league/world';
import { learnUsage } from '../../src/league/usage/learn';
import type { TraitState } from '../../src/league/usage/traits';
import { applySandbox, tidySandbox } from '../../src/league/sandbox';
import { SMALL as LEAGUE, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';
import { defenseMoved, offenseMoved } from './speed_measure';

const SMALL = quickLearn(LEAGUE);
/** How fast each side of a league adapts (src/league/adapt/speed.ts, docs/decisions/adaptation_speed.md). */

const at = (speed: LeagueSpeed, w: LeagueWorld = newWorld(smallFranchise(11), { adaptive: true })): LeagueWorld => applySandbox(w, { speed });
const OFF_O: AdaptRates = { offense: 0, defense: 1 }, OFF_D: AdaptRates = { offense: 1, defense: 0 };

/** One season of a small league played at Normal, once: every speed's offseason below runs on its film. */
let season: { w: LeagueWorld; season: LeagueSeason } | null = null;
function played(): { w: LeagueWorld; season: LeagueSeason } {
  if (season) return season;
  const year = (w: LeagueWorld): { w: LeagueWorld; season: LeagueSeason } => {
    let j = startYear(w, SMALL);
    while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
    return { w: j.start, season: j.season };
  };
  const first = year(newWorld(smallFranchise(11), { adaptive: true }));
  return (season = year(rest(first.w, first.season)));
}
/** An offseason whose practices are short (what is tried, kept and moved is all these tests read). */
const QUICK = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 6, screen: { ...DEFAULT_ADAPT_CONFIG.invent.screen, snaps: 0 } } };
const rest = (w: LeagueWorld, s: LeagueSeason): LeagueWorld => afterSeason(w, s, ruledOf(w, SMALL), SMALL, undefined, QUICK);
const offseasonAt = (speed: LeagueSpeed): { before: LeagueWorld; after: LeagueWorld } => {
  const p = played(), before = at(speed, p.w);
  return { before, after: rest(before, p.season) };
};

describe('the setting', () => {
  it('a league that says nothing, or says it wrong, is Normal', () => {
    expect(ratesOf({})).toBe(NORMAL_RATES);
    expect(ratesOf({ extra: { sandbox: {} } })).toBe(NORMAL_RATES);
    expect(speedOf({ extra: { sandbox: { speed: { offense: 'warp', defense: 'fast' } } } })).toEqual({ offense: 'normal', defense: 'fast' });
    expect(trimSpeed({ offense: 'normal', defense: 'off', x: 1 })).toEqual({ defense: 'off' });
    expect(tidySandbox({ speed: { offense: 'normal' } })).toEqual({});
  });

  it('each side has its own, saved with the league, and Off, Slow, Normal and Fast come in that order', () => {
    expect(ratesOf(at({ offense: 'off', defense: 'fast' }).franchise)).toEqual({ offense: 0, defense: 2 });
    const r = (['off', 'slow', 'normal', 'fast'] as const).map((s) => ratesOf(at({ defense: s }).franchise).defense);
    expect(r).toEqual([...r].sort((a, b) => a - b));
    expect(new Set(r).size).toBe(4);
    // Set back to Normal, nothing is left of it.
    expect(at({}, at({ offense: 'off' })).franchise.extra?.['sandbox']).toEqual({});
  });

  it('knows whose each thing is: kicking down and the try belong to the team with the ball, the package to the defense', () => {
    expect(['fourth@f1-d1|go', 'fourthWp@f1-d1|go', 'try@kick|two', 'flip@run-mid|flip', 'lat@normal|off', 'check@7-1|stay'].map(sideOfDecision)).toEqual(Array(6).fill('offense'));
    expect(['pkg@3wr-long|nickel', 'design@base.mesh|own', 'evo@x|y'].map(sideOfDecision)).toEqual(Array(3).fill('defense'));
    expect([rateAt(OFF_O, 'WR'), rateAt(OFF_O, 'CB'), rateAt(OFF_O, 'K'), rateAt(OFF_D, 'DT')]).toEqual([0, 1, 1, 0]);
  });
});

const line = (n: number, epa: number): Tape['plays'][string] => [n, 0, 0, 0, 0, epa * 100] as unknown as Tape['plays'][string];
const film = (): Tape => ({ plays: { a: line(50, 5), b: line(30, -4) }, sits: { 'a@early-long': line(20, 2) }, teams: { t: { a: line(10, 1) }, u: { b: line(30, -4) } }, carriers: { 'RB:220': line(40, 3) }, matchups: { 'zone+0|a': line(25, 3) }, defSits: { 'zone+0@early-long': line(12, 1) }, ep: {}, decisions: { 'fourth@f1-d1|go': line(6, 1), 'pkg@3wr-long|nickel': line(9, -1) } }) as unknown as Tape;
const staff = (): TeamStaff => ({ teamId: 't', style: { runLean: 0, trust: 1, curiosity: 1, copycat: 0.5, scheme: 'cover3' }, book: [], beliefs: { a: [40, 4], c: [20, 1] }, defense: { 'zone+0|a': [30, 2] }, bodies: { 'RB:200': [20, 1] }, decisions: { 'fourth@f1-d1|go': [10, 2], 'pkg@3wr-long|nickel': [10, 1] } });

describe('film', () => {
  it('at Normal, studied exactly as ever; a side that is Off keeps what it had and the other learns as ever', () => {
    const plain = studyFilm(1, 2030, staff(), film(), 0.5);
    expect(studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, { offense: 1, defense: 1 })).toEqual(plain);
    const o = studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, OFF_O), d = studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, OFF_D);
    expect([o.beliefs, o.bodies, o.decisions!['fourth@f1-d1|go']]).toEqual([staff().beliefs, staff().bodies, [10, 2]]);
    expect([o.defense, o.decisions!['pkg@3wr-long|nickel']]).toEqual([plain.defense, plain.decisions!['pkg@3wr-long|nickel']]);
    expect([d.defense, d.decisions!['pkg@3wr-long|nickel']]).toEqual([staff().defense, [10, 1]]);
    expect([d.beliefs, d.bodies, d.decisions!['fourth@f1-d1|go']]).toEqual([plain.beliefs, plain.bodies, plain.decisions!['fourth@f1-d1|go']]);
  });

  it('a defense goes on getting to know plays when its own offense has stopped learning, and stops when it is Off itself', () => {
    const plain = studyFilm(1, 2030, staff(), film(), 0.5), o = studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, OFF_O), d = studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, OFF_D);
    for (const p of ['a', 'b', 'c']) expect(familiarity(o, p, 1), p).toBe(familiarity(plain, p, 1));
    for (const p of ['a', 'b', 'c']) expect(familiarity(d, p, 1), p).toBe(familiarity(staff(), p, 1));
    // In season too.
    expect(familiarity(withSeasonFilm(staff(), film(), undefined, OFF_O), 'b', 1)).toBe(familiarity(withSeasonFilm(staff(), film()), 'b', 1));
    expect(withSeasonFilm(staff(), film(), undefined, OFF_D)).toMatchObject({ defense: staff().defense, beliefs: withSeasonFilm(staff(), film()).beliefs });
    const still = staff();
    expect(withSeasonFilm(still, film(), undefined, { offense: 0, defense: 0 })).toBe(still);
  });

  it('an offense goes on learning what beats each call when defenses have stopped, and has no use for it when it is Off itself', () => {
    const plain = studyFilm(1, 2030, staff(), film(), 0.5), d = studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, OFF_D);
    expect([offenseView(d).defense, d.defense]).toEqual([plain.defense, staff().defense]);
    expect(offenseView(withSeasonFilm(staff(), film(), undefined, OFF_D)).defense).toEqual(withSeasonFilm(staff(), film()).defense);
    // Off, it keeps what it had, and goes on from there when it learns again (not from what defenses have learned since).
    const still = studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, OFF_O);
    expect(offenseView(still).defense).toEqual(staff().defense);
    expect(offenseView(studyFilm(1, 2031, still, film(), 0.5)).defense).toEqual(studyFilm(1, 2031, staff(), film(), 0.5).defense);
    expect(offenseView(plain)).toBe(plain);
  });

  it('back at one speed, what was counted apart meets and is kept once', () => {
    let s = studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, OFF_D);
    expect([s.known, s.callFilm].every(Boolean)).toBe(true);
    let years = 0;
    while ((s.known || s.callFilm) && years < 40) s = studyFilm(1, 2031 + years++, s, film(), 0.5);
    expect([s.known, s.callFilm]).toEqual([undefined, undefined]);
    expect(years).toBeGreaterThan(1);
  });

  it('a faster side both learns and forgets sooner', () => {
    const n = (r: number): Record<string, [number, number]> => studyFilm(1, 2030, staff(), film(), 0.5, DEFAULT_ADAPT_CONFIG, { offense: r, defense: r }).beliefs;
    const was = [0, 0.5, 1, 2].map((r) => n(r)['c']![0]), fresh = [0.5, 1, 2].map((r) => n(r)['b']![0]);
    expect(was).toEqual([...was].sort((a, b) => b - a));
    expect(fresh).toEqual([...fresh].sort((a, b) => a - b));
    expect([keepAt(0.5, 0), keepAt(0.5, 1), keepAt(0.5, 2)]).toEqual([1, 0.5, 0.25]);
  });

  it('what a defense expects a team to run: last season’s at Normal, part of the way at Slow, what it always did when Off', () => {
    const was = { a: 100 }, now = { a: 20, b: 60 };
    expect(mixAfter(was, now, 1)).toBe(now);
    expect(mixAfter(was, now, 2)).toBe(now);
    expect(mixAfter(was, now, 0)).toEqual(was);
    expect(mixAfter(was, now, 0.5)).toEqual({ a: 50, b: 30 });
    expect(mixInSeason({ b: 5 }, film(), 'u', undefined, 0)).toEqual({ b: 5 });
    expect(mixInSeason({ b: 5 }, film(), 'u', undefined, 0.5)).toEqual({ b: 20 });
  });
});

describe('film of the snaps you play yourself', () => {
  const played = (speed: LeagueSpeed) => addLiveFilm({ ...smallFranchise(11), extra: { sandbox: { speed } } }, 't', { games: 1, plays: { a: [40, 4] }, defense: { 'zone+0|a': [40, 4] } });
  it('fades as ever at Normal, not at all when Off, and nothing you play then is added', () => {
    const f = played({}), y = f.clock.year, n = (s: typeof f, years: number): number[] => { const x = withLiveFilm(staff(), liveFilmsOf(s)!['t'], y + years); return [x.beliefs['a']![0] - 40, x.defense['zone+0|a']![0] - 30]; };
    expect(agedLiveFilm(f)).toBe(f);
    const set = (s: typeof f, speed: LeagueSpeed): typeof f => ({ ...s, extra: { ...s.extra, sandbox: { speed } } });
    const off = agedLiveFilm(agedLiveFilm(set(f, { offense: 'off', defense: 'fast' }))), now = n(f, 0);
    expect(n(off, 2)[0]).toBeCloseTo(now[0]!, 8);
    expect(n(off, 2)[1]).toBeCloseTo(n(f, 4)[1]!, 8);
    expect(n(f, 2)[0]).toBeLessThan(now[0]!);
    // Playing on for years with both sides Off pushes none of it out, as it does at Normal.
    const on = (speed: LeagueSpeed): number => { let s = set(f, speed); for (let i = 1; i <= 8; i++) s = addLiveFilm({ ...agedLiveFilm(s), clock: { ...s.clock, year: y + i } }, 't', { games: 1, plays: {}, defense: {} }); return n(s, 8)[0]!; };
    expect(on({ offense: 'off', defense: 'off' })).toBeCloseTo(now[0]!, 8);
    expect(on({ offense: 'off' })).toBeCloseTo(now[0]!, 8);
    expect(on({})).toBe(0);
    expect(liveFilmsOf(played({ offense: 'off' }))!['t']![String(y)]!.plays).toEqual({});
  });
});

describe('an offseason, the same season’s film at every speed', () => {
  // The two seasons under every test here, played once.
  beforeAll(() => { played(); }, 180_000);

  const each = (w: LeagueWorld, f: (s: TeamStaff) => unknown): unknown => Object.fromEntries(Object.entries(w.adapt!.staffs).map(([t, s]) => [t, f(s)]));
  const books = (w: LeagueWorld): unknown => each(w, (s) => s.book);
  const schemes = (w: LeagueWorld): unknown => each(w, (s) => [s.style, s.defense, s.defenseBook, w.adapt!.mix[s.teamId]]);

  it('Normal is the league with no setting, bit for bit', () => {
    const p = played(), plain = rest(p.w, p.season);
    const same = offseasonAt({ offense: 'normal', defense: 'normal' }).after;
    expect(JSON.stringify(same)).toBe(JSON.stringify(plain));
    expect(plain.history.at(-1)).not.toHaveProperty('speeds');
  });

  it('Off freezes its side: no new, copied or dropped play, no scheme moved, nothing on film; the other side is free', () => {
    const o = offseasonAt({ offense: 'off' }), d = offseasonAt({ defense: 'off' }), n = offseasonAt({});
    expect(books(o.after)).toEqual(books(o.before));
    expect(o.after.history.at(-1)!.adapt).toMatchObject({ tried: 0, invented: 0, copied: 0, dropped: 0 });
    for (const [t, s] of Object.entries(o.after.adapt!.staffs)) expect([t, s.beliefs, s.bodies]).toEqual([t, o.before.adapt!.staffs[t]!.beliefs, o.before.adapt!.staffs[t]!.bodies]);
    expect(offenseMoved(o.before.adapt!, o.after.adapt!)).toEqual({ calls: 0, fourth: 0, side: 0 });
    expect(schemes(o.after)).toEqual(schemes(n.after));

    expect(schemes(d.after)).toEqual(schemes(d.before));
    expect(defenseMoved(d.before.adapt!, d.after.adapt!)).toEqual({ scheme: 0, calls: 0, pack: 0 });
    // A defense that is Off also keeps what it wants in a man, so its draft and cuts leave other rosters, and an offense
    // tries its ideas with its own men (docs/decisions/adaptation_speed.md): the two learn here on the same rosters, Normal's.
    const learned = (speed: LeagueSpeed, b: LeagueWorld): typeof n.after.adapt => adaptOffseason(at(speed, n.after).franchise, b.adapt!, played().season.tape, played().season.year + 1, b.rules, ruledOf(b, SMALL).game, QUICK).adapt;
    const plays = (a: typeof n.after.adapt): unknown => Object.fromEntries(Object.entries(a!.staffs).map(([t, s]) => [t, s.book]));
    const normal = learned({}, n.before), off = learned({ defense: 'off' }, d.before), moved = offenseMoved(n.before.adapt!, n.after.adapt!);
    expect(plays(normal)).toEqual(books(n.after));
    expect(offenseMoved(n.before.adapt!, normal!)).toEqual(moved);
    expect(plays(off)).toEqual(books(n.after));
    expect(offenseMoved(d.before.adapt!, off!)).toEqual(moved);
  }, 60_000);

  it('Off, Slow, Normal and Fast come out in that order, on both sides', () => {
    const speeds = ['off', 'slow', 'normal', 'fast'] as const, rising = (xs: number[]): void => { for (let i = 1; i < xs.length; i++) expect(xs[i]!, xs.join(', ')).toBeGreaterThan(xs[i - 1]!); };
    const o = speeds.map((s) => offseasonAt({ offense: s })), d = speeds.map((s) => offseasonAt({ defense: s }));
    rising(o.map((x) => x.after.history.at(-1)!.adapt!.tried));
    rising(o.map((x) => offenseMoved(x.before.adapt!, x.after.adapt!).calls));
    rising(d.map((x) => defenseMoved(x.before.adapt!, x.after.adapt!).scheme));
  }, 60_000);

  it('the coach dials multiply with it: twice as curious a coach in a Slow league tries what he would in a Normal one', () => {
    const p = played(), curious = (k: number, w: LeagueWorld): LeagueWorld => ({ ...w, adapt: { ...w.adapt!, staffs: Object.fromEntries(Object.entries(w.adapt!.staffs).map(([t, s]) => [t, { ...s, style: { ...s.style, curiosity: 0.5 * k } }])) } });
    const tried = (w: LeagueWorld): number => rest(w, p.season).history.at(-1)!.adapt!.tried;
    expect(tried(curious(2, at({ offense: 'slow' }, p.w)))).toBe(tried(curious(1, p.w)));
  }, 60_000);

  it('schemes: half as fast, twice as fast, and never past the target', () => {
    const p = played(), s = p.w.adapt!, input = { games: p.season.games, allowed: Object.fromEntries(Object.keys(s.staffs).map((t, i) => [t, 20 + i])), mix: s.mix };
    expect(evolveSchemes(s.staffs, input, 7, 2030, undefined, undefined, undefined, 0)).toEqual(s.staffs);
    expect(evolveSchemes(s.staffs, input, 7, 2030, undefined, undefined, undefined, 1)).toEqual(evolveSchemes(s.staffs, input, 7, 2030));
    const far = evolveSchemes(s.staffs, input, 7, 2030, undefined, undefined, undefined, 50);
    for (const x of Object.values(far)) for (const v of Object.values(x.style.schemeMix!)) expect(Number.isFinite(v) && v >= 0).toBe(true);
  });
});

describe('which men a side comes to want', () => {
  it('a side that is Off keeps what it thought of positions, bodies and rotation; each man’s own film is still kept', () => {
    const p = played(), f = p.w.franchise, tape = p.season.tape.usage;
    const plain = learnUsage(p.w.usage, tape, f, f), still = learnUsage(p.w.usage, tape, at({ offense: 'off' }, p.w).franchise, f);
    expect(still.players).toEqual(plain.players);
    for (const pos of ['WR', 'OT', 'QB'] as const) { expect(still.pos[pos], pos).toEqual(p.w.usage!.pos[pos]); expect(still.touch[pos], pos).toEqual(p.w.usage!.touch[pos]); expect(still.used[pos], pos).toEqual(p.w.usage!.used[pos]); }
    for (const pos of ['CB', 'DT'] as const) { expect(still.pos[pos], pos).toEqual(plain.pos[pos]); expect(still.used[pos], pos).toEqual(plain.used[pos]); }
    const lines = (u: typeof plain, pos: string): unknown => Object.entries(u.bodies).filter(([k]) => k.startsWith(`${pos}:`));
    expect(lines(still, 'CB')).toEqual(lines(plain, 'CB'));
    expect(lines(still, 'WR')).toEqual(lines(p.w.usage!, 'WR'));
    expect(lines(plain, 'WR')).not.toEqual(lines(p.w.usage!, 'WR'));
  });

  it('what practice under new rules says a position is worth: nothing when Off, half way at Slow, all of it at Normal and Fast', () => {
    const found = { version: 1, key: 'k', year: 1, snaps: 1, kinds: {}, paid: 1, whole: { WR: 100, CB: 40 }, by: { WR: { speed: { w: 10, mean: 70 } }, CB: { speed: { w: 6, mean: 72 } } } } as TraitState;
    expect(traitsAt(found, undefined, NORMAL_RATES)).toBe(found);
    expect(traitsAt(found, undefined, { offense: 2, defense: 2 })).toBe(found);
    expect(traitsAt(found, undefined, OFF_O)).toMatchObject({ whole: { CB: 40 }, by: { CB: found.by.CB } });
    expect(traitsAt(found, undefined, OFF_O).by).not.toHaveProperty('WR');
    const slow = traitsAt(found, { ...found, whole: { WR: 60 }, by: {} }, { offense: 0.5, defense: 1 });
    expect([slow.whole.WR, slow.by.WR!.speed!.w]).toEqual([80, 5]);
    // Off with something learned before: it stays, under new rules too.
    expect(traitsAt(found, { ...found, key: 'old', whole: { WR: 60 }, by: {} }, OFF_O)).toMatchObject({ key: 'k', whole: { WR: 60, CB: 40 } });
    expect(traitsAt(found, { ...found, whole: { WR: 60 }, by: {} }, OFF_O).whole.WR).toBe(60);
  });

  it('what players’ own choices earned counts by the side of the man', () => {
    const learned = { q: { juke: [4, 100] }, c: { juke: [2, 50] } } as never, players = { q: { position: 'WR' }, c: { position: 'CB' } };
    expect(learnedAt(learned, players)).toBe(learned);
    expect(learnedAt(learned, players, OFF_O)).toEqual({ c: { juke: [2, 50] } });
    expect(learnedAt(learned, players, { offense: 0.5, defense: 2 })).toEqual({ q: { juke: [2, 50] }, c: { juke: [4, 100] } });
  });
});

/** A run's steps to the end. */
function playOut(g: ReturnType<typeof startGame>): void { for (let r = g.step(); !r.done; r = g.step()); }

describe('in a game and through a season', () => {
  it('a side that is Off reads nothing of the game in front of it; the other does', () => {
    const p = played(), t = p.w.franchise.league.teams.map((x) => x.id);
    const reads = (speed: LeagueSpeed) => {
      const w = at(speed, p.w), c = coachingOf(w)!, g = startGame(w.franchise, t[0]!, t[1]!, 5, { config: { ...SMALL.game, engine: { ...SMALL.game.engine, next: { ad: { enabled: true }, ao: { enabled: true } } } as never }, staffs: staffsOf(c, t[0]!, t[1]!, p.season.tape)!, ep: c.ep });
      playOut(g);
      const r = g.view().reads!;
      return { offense: r[0].offense[0] + r[1].offense[0], defense: r[0].defense[0] + r[1].defense[0] };
    };
    const n = reads({}), o = reads({ offense: 'off' }), d = reads({ defense: 'off' });
    expect(Math.min(n.offense, n.defense)).toBeGreaterThan(0);
    expect([o.offense, o.defense > 0]).toEqual([0, true]);
    expect([d.defense, d.offense > 0]).toEqual([0, true]);
    // Nor does a defense that is Off lean to the side its film says a team runs to.
    const sides = (speed: LeagueSpeed) => staffsOf(coachingOf(at(speed, p.w)), t[0]!, t[1]!, p.season.tape)![0].opponentSides;
    expect(sides({})).toBeDefined();
    expect(sides({ defense: 'off' })).toBeUndefined();
  });

  it('the season keeps the speed it was played at, and the week it was changed', () => {
    const f = at({ defense: 'slow' }).franchise;
    expect(newSeason(f, SMALL).speeds).toEqual([[1, 'normal', 'slow']]);
    expect(newSeason(smallFranchise(11), SMALL)).not.toHaveProperty('speeds');
    // Changed twice in one week: what was never played at isn't kept.
    const s0: { week: number; speeds?: SpeedStamp[] } = { week: 3 };
    const s1 = stampSpeed(s0, at({ offense: 'off' }).franchise), s2 = stampSpeed(s1, at({ offense: 'fast' }).franchise);
    expect(s2.speeds).toEqual([[4, 'fast', 'normal']]);
    expect(stampSpeed(s2, at({ offense: 'fast' }).franchise)).toBe(s2);
    // Set back before a game was played: nothing happened.
    expect(stampSpeed(s1, at({}).franchise)).toEqual({ week: 3 });
    // Between the last week and the playoffs, and once a champion is crowned (that season was played as it was).
    const over: { week: number; schedule: { weeks: number }; speeds?: SpeedStamp[] } = { week: 18, schedule: { weeks: 18 } };
    expect(PLAYOFFS).toBe(PLAYOFF_WEEK);
    expect(stampSpeed(over, at({ offense: 'off' }).franchise)).toMatchObject({ speeds: [[PLAYOFFS, 'off', 'normal']] });
    // Changed again there: a round may have been played in between, so both are kept.
    expect(stampSpeed(stampSpeed(over, at({ offense: 'off' }).franchise), at({}).franchise).speeds).toEqual([[PLAYOFFS, 'off', 'normal'], [PLAYOFFS, 'normal', 'normal']]);
    const done = { ...over, champion: 'x' };
    expect(stampSpeed(done, at({ offense: 'off' }).franchise)).toBe(done);

    let j = startYear(newWorld(smallFranchise(11), { adaptive: true }), SMALL);
    for (let i = 0; i < 2; i++) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
    j = resumeYear(at({ offense: 'off' }, j.start), SMALL, j.season);
    expect(j.context.coaching!.rates).toEqual({ offense: 0, defense: 1 });
    while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
    const w = finishYear(j).world!;
    expect(w.history.at(-1)!.speeds).toEqual([[3, 'off', 'normal']]);
    expect(w.history.at(-1)!.adapt).toMatchObject({ tried: 0, copied: 0 });
  }, 60_000);
});
