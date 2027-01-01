import { describe, expect, it } from 'vitest';
import { afterSeason, coachingOf, franchiseOf, newWorld, pendingJobs, playGame, playJob, practiceAhead, ruledOf, staffsOf, startYear, withResults, worldOf, type LeagueSeason, type LeagueWorld } from '../../../src/league';
import { OWN, evolved, evoMemo, holdsUp, pickDefense, startingBook } from '../../../src/league/adapt/defense_evo';
import { DEFAULT_DEFENSE_EVO } from '../../../src/league/adapt/defense_evo_config';
import { newDefenseDesign } from '../../../src/league/adapt/defense_design';
import { DEFAULT_ADAPT_CONFIG } from '../../../src/league/adapt/learn';
import { callKey } from '../../../src/league/adapt/staff';
import { DEFAULT_LEARNING, type LeagueLearning } from '../../../src/league/learning/config';
import { NEW_DEFENSE_EVO, defensesEvolve, defensesSeen, evoIn, playsFaced } from '../../../src/league/learning/defenses';
import { classicTape, learningNow } from '../../../src/league/learning/state';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { emptyTape } from '../../../src/league/match';
import { SMALL as LEAGUE, smallFranchise } from '../fixtures';
import { quickLearn } from '../quick_learn';

/** Defenses that evolve, inside the new system and nowhere else (src/league/learning/defenses.ts). */

// Classic's own setting is said, not left to its default: what is tested is the new system's switch beside a classic without.
const QUIET = quickLearn(LEAGUE), SMALL = { ...QUIET, game: { ...QUIET.game, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: false } } }, ON: LeagueLearning = { system: 'new', defenses: { enabled: true } };
// Tiny practice, and a bar most ideas clear: what is tested is where things go, not which are good.
const QUICK = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 1, snaps: 6, screen: { ...DEFAULT_ADAPT_CONFIG.invent.screen, snaps: 0 } } };
const learnBy = (w: LeagueWorld, learning: LeagueLearning): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), learning });
const fresh = (): LeagueWorld => newWorld(smallFranchise(11), { adaptive: true });
const play = (w: LeagueWorld): { w: LeagueWorld; season: LeagueSeason } => {
  let j = startYear(w, SMALL);
  while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  return { w: j.start, season: j.season };
};
const rest = (w: LeagueWorld, s: LeagueSeason): LeagueWorld => afterSeason(w, s, ruledOf(w, SMALL), SMALL, undefined, QUICK);
let had: { w: LeagueWorld; season: LeagueSeason; after: LeagueWorld } | null = null;
/** One season on new with its defenses evolving, and the summer after it. */
const year = () => (had ??= (() => { const p = play(learnBy(fresh(), ON)); return { ...p, after: rest(p.w, p.season) }; })());
const evoKeys = (m: Readonly<Record<string, unknown>> | undefined): string[] => Object.keys(m ?? {}).filter((k) => k.startsWith('evo@'));

describe('the switch', () => {
  it('ships off, and only the new system reads it', () => {
    expect(DEFAULT_LEARNING.defenses.enabled).toBe(false);
    const w = fresh(), on = learnBy(w, ON);
    expect(defensesEvolve(w.franchise)).toBe(false);
    expect(defensesEvolve(learnBy(w, { system: 'new' }).franchise)).toBe(false);
    expect(defensesEvolve(learnBy(w, { defenses: { enabled: true } }).franchise)).toBe(false);
    expect(defensesEvolve(on.franchise)).toBe(true);
    expect(evoIn({}, undefined)).toBe(DEFAULT_DEFENSE_EVO);
    expect(evoIn({}, learningNow(learnBy(w, { system: 'new' })))).toBe(DEFAULT_DEFENSE_EVO);
    expect(evoIn({}, learningNow(on))).toBe(NEW_DEFENSE_EVO);
  });
});

describe('a league with it on', { timeout: 180_000 }, () => {
  it('calls its own defenses, each team films its own, and every staff comes out of the summer with a book', () => {
    const { season, after } = year();
    expect(evoKeys(season.tape.decisions).some((k) => !k.endsWith(`|${OWN}`))).toBe(true);
    for (const teams of Object.values(season.tape.own!)) for (const f of Object.values(teams)) expect(evoKeys(f.without.decisions).some((k) => !k.endsWith(`|${OWN}`))).toBe(true);
    for (const st of Object.values(after.adaptNew!.staffs)) expect(st.defenseBook!.filter(evolved).length).toBeGreaterThan(5);
    expect((after.history.at(-1)!.adapt as { defenses?: { tried: number } }).defenses!.tried).toBeGreaterThan(0);
  });

  it('leaves classic\'s memory without any of it', () => {
    const { season, after } = year();
    expect(evoKeys(classicTape(season.tape, false).decisions)).toEqual([]);
    expect(evoKeys(classicTape(season.tape, true).decisions).length).toBeGreaterThan(0);
    for (const st of Object.values(after.adapt!.staffs)) { expect(st.defenseBook ?? []).toEqual([]); expect(evoKeys(st.decisions)).toEqual([]); }
    expect(after.adapt!.defenses).toBeUndefined();
  });

  it('switched off again, or back to classic, nobody plays them and the games are the ones without', () => {
    const { after } = year(), game = (w: LeagueWorld, strip = false) => {
      const c = coachingOf(w, ruledOf(w, SMALL).game)!, [h, a] = w.franchise.league.teams.map((t) => t.id) as [string, string], s = staffsOf(c, h, a, emptyTape())!;
      if (strip) for (const g of s) g.staff = { ...g.staff, defenseBook: [] };
      return playGame(w.franchise, h, a, 5, { config: SMALL.game, staffs: s, ep: c.ep });
    };
    const off = learnBy(after, { system: 'new' });
    expect(off.adaptNew!.staffs).toEqual(after.adaptNew!.staffs);
    expect(game(off)).toEqual(game(off, true));
    expect(game(off).tape.defDesigns).toBeUndefined();
    expect(game(after).tape.defDesigns).toBeDefined();
    expect(game(learnBy(after, {})).tape.defDesigns).toBeUndefined();
  });

  it('practice worked out ahead by other threads gives the same summer, and the save keeps the books', () => {
    const { w, season, after } = year(), ruled = ruledOf(w, SMALL), ids = w.franchise.league.teams.map((t) => t.id);
    const ahead = [ids.slice(0, 4), ids.slice(4)].flatMap((teams) => practiceAhead(w, season, ruled, teams, SMALL, undefined, QUICK));
    expect(ahead.filter(([k]) => k.startsWith('tryout|') && k.endsWith('|n')).length).toBeGreaterThan(20);
    expect(afterSeason(w, season, ruled, SMALL, undefined, QUICK, { practice: ahead })).toEqual(after);
    expect(worldOf(JSON.parse(JSON.stringify(franchiseOf(after, null)))).adaptNew!.staffs).toEqual(JSON.parse(JSON.stringify(after.adaptNew!.staffs)));
  });

  it('a year on classic leaves the books as they were, to be played from once it is back on', () => {
    const { after } = year(), p = play(learnBy(after, {})), back = learnBy(rest(p.w, p.season), ON), books = (x: LeagueWorld) => Object.values(x.adaptNew!.staffs).map((s) => s.defenseBook);
    expect(p.season.tape.defDesigns).toBeUndefined();
    expect(books(back)).toEqual(books(after));
  });

  it('a defense handed to a game that the rules don\'t allow leaves the staff its own', () => {
    const { after } = year(), c = coachingOf(after, ruledOf(after, SMALL).game)!, [h, a] = after.franchise.league.teams.map((t) => t.id) as [string, string], s = staffsOf(c, h, a, emptyTape())!;
    const bad = newDefenseDesign('def.9'); bad.men[2] = { at: { x: 2, y: -3 }, duty: null };
    const game = (d?: typeof bad) => playGame(after.franchise, h, a, 5, { config: SMALL.game, staffs: [s[0], d ? { ...s[1], defenseDesign: d } : s[1]], ep: c.ep });
    expect(game(bad)).toEqual(game());
  });
});

describe('what it does differently', () => {
  it('practices against what its defense has faced, never its own offense; the rest of the league past 1 on the slider', () => {
    const { w, season } = year(), me = w.franchise.league.teams[0]!.id, at = (coaches: number) => playsFaced(season.tape, me, { ...learningNow(w)!, config: { ...learningNow(w)!.config, coaches } });
    const sum = (m: Record<string, number>): number => Object.values(m).reduce((a, b) => a + b, 0), faced = Object.values(season.tape.own!).reduce((n, t) => n + Object.values(t[me]!.without.plays).reduce((a, l) => a + l[0], 0), 0);
    expect(sum(at(0))).toBe(faced);
    expect(at(1)).toEqual(at(0));
    expect(sum(at(1.5))).toBeGreaterThan(faced);
    expect(sum(at(2))).toBeCloseTo(Object.values(season.tape.plays).reduce((a, l) => a + l[0], 0), 6);
    expect(sum(playsFaced({ ...season.tape, own: undefined } as never, me, learningNow(w)!))).toBe(Object.values(season.tape.plays).reduce((a, l) => a + l[0], 0));
  });

  it('counts the snaps of each defense on a staff\'s own film', () => {
    const l = (n: number): [number, number, number, number, number, number] => [n, 0, 0, 0, 0, 0], seen = defensesSeen({ decisions: { 'evo@a:run:nickel|def.x.1.0': l(4), 'evo@a:pass:nickel|def.x.1.0': l(3), 'evo@a:pass:nickel|own': l(9), 'package@a|def.x.1.0': l(50) } });
    expect([seen('def.x.1.0'), seen('own'), seen('def.y.1.0')]).toEqual([7, 9, 0]);
  });

  it('a second look holds only by what its own snaps show, and how sure they are', () => {
    const bar = { keepMargin: 0.05, errors: 1 };
    expect(holdsUp([100, -20, 100], bar)).toBe(true);
    expect(holdsUp([100, -3, 100], bar)).toBe(false);
    // As far ahead, but one in a few snaps did it.
    expect(holdsUp([10, -2, 100], bar)).toBe(false);
    // The very same defense: no difference, so never.
    expect(holdsUp([100, 0, 0], bar)).toBe(false);
  });

  it('a staff set on one coverage keeps calling it: its book is called as far as it has the like', () => {
    const style = { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, staff = { defenseBook: [], decisions: {}, defense: {}, style }, book = startingBook(0);
    const mine = (cover: string) => book.filter((e) => e.design.packageId === 'nickel' && e.design.call!.coverage === cover);
    const have = book.find((e) => e.design.packageId === 'nickel')!, lacks = 'cover9', odds = (on: string) => new Map<string, number>([[callKey(have.design.call!), on === 'has' ? 1000 : 0.01], [lacks, on === 'has' ? 0.01 : 1000]]);
    expect(mine(have.design.call!.coverage).length).toBeGreaterThan(0);
    const share = (on: string, cfg = NEW_DEFENSE_EVO): number => { let n = 0; for (let i = 0; i < 400; i++) if (pickDefense(staff, { packageId: 'nickel' }, 'early-long', null, odds(on), new Map(), [], (i + 0.5) / 400, () => true, cfg, undefined, evoMemo(book)).entry) n++; return n / 400; };
    expect(share('has')).toBeGreaterThan(0.35);
    expect(share('lacks')).toBeLessThan(0.15);
    expect(share('lacks', { ...DEFAULT_DEFENSE_EVO, enabled: true })).toBeGreaterThan(0.35);
  });
});
