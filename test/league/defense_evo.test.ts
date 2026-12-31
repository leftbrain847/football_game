/**
 * Defenses evolve the way offenses do (src/league/adapt/defense_evo.ts, defense_mutate.ts, defense_base.ts): a starting
 * book, ideas crossed or edited from it, practice beside the parent on the same snaps, film that moves the calls,
 * copying and the trim. Off: nothing.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { COL, coachingOf, newSeason, playGame, replayPlay, stateCheck, weekJobs } from '../../src/league';
import { BASE_DEFENSES } from '../../src/league/adapt/defense_base';
import { giveDefense, type DefenseBookEntry } from '../../src/league/adapt/defense_book';
import { decodeDefenseDesign, defenseLegalityOf, encodeDefenseDesign, isDefenseLegal, newDefenseDesign, type DefenseDesign } from '../../src/league/adapt/defense_design';
import { OWN, deepSeats, evoBookOf, evoCell, evoKey, evolveDefenses, facedKey, facedPlays, pickDefense, practicePaired, startingBook, startingShare, type EvoOffseason } from '../../src/league/adapt/defense_evo';
import { DEFAULT_DEFENSE_EVO, type DefenseEvoConfig } from '../../src/league/adapt/defense_evo_config';
import { crossDefenses, defenseIdeaFrom, defenseText, type IdeaField } from '../../src/league/adapt/defense_mutate';
import { DEFAULT_EPA_CONFIG } from '../../src/league/adapt/epa';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, practicePrep, type AdaptConfig, type PracticeMemo } from '../../src/league/adapt/learn';
import { baseBook } from '../../src/league/adapt/program';
import { DEFAULT_CALLER_CONFIG, callKey, callOptions, type TeamStaff } from '../../src/league/adapt/staff';
import { emptyTape, startGame, type Tape, type TapeLine } from '../../src/league/match';
import { staffsOf } from '../../src/league/season';
import { seeded } from '../../src/teams';
import { TINY, adaptedWorld, fingerprint } from './stepper_fixtures';

const base = DEFAULT_GAME_CONFIG, field: IdeaField = { seatsOf: (p) => deepSeats(base, p), base, hits: [] }, on: DefenseEvoConfig = { ...DEFAULT_DEFENSE_EVO, enabled: true };
const parents = BASE_DEFENSES.map((b) => b.design), of = (id: string): DefenseDesign => parents.find((d) => d.id === id) ?? parents[0]!;
const inPackage = (p: string): DefenseDesign[] => parents.filter((d) => d.packageId === p);

describe('the starting book', () => {
  it('is whole defenses, each legal, each its own, with every zone it names its own (so it can be turned over)', () => {
    expect(new Set(parents.map((d) => d.id)).size).toBe(parents.length);
    expect(new Set(parents.map(defenseText)).size).toBe(parents.length);
    for (const d of parents) {
      expect(defenseLegalityOf(d, base), d.id).toEqual([]);
      expect(d.packageId && d.call, d.id).toBeTruthy();
      // A zone of the engine's own can't be turned over, so only one over the ball may be used.
      for (const m of d.men) if (m.duty?.kind === 'cover') expect(d.areas?.[m.duty.area] ?? (base.defense.areas[m.duty.area]?.x === 0), d.id).toBeTruthy();
      expect(decodeDefenseDesign(encodeDefenseDesign(d))).toEqual({ design: d, problems: [] });
    }
  });
  it('each staff starts with its own share: the same whenever asked, not the same as the next one\'s, some for every package', () => {
    const of = (team: string): string[] => startingShare(7, team, base, 1).map((e) => e.design.id);
    expect(of('a')).toEqual(of('a'));
    expect(of('a')).not.toEqual(of('b'));
    expect(of('a').length).toBeLessThan(parents.length);
    expect(new Set(startingShare(7, 'a', base, 1).map((e) => e.design.packageId))).toEqual(new Set(parents.map((d) => d.packageId)));
  });
  it('is what a staff calls from until it has a book of its own; the user\'s gifts are not in it', () => {
    expect(evoBookOf({}).map((e) => e.design.id)).toEqual(parents.map((d) => d.id));
    expect(evoBookOf({ defenseBook: [{ design: parents[0]!, since: 1, origin: 'user' }] })).toHaveLength(parents.length);
    expect(evoBookOf({ defenseBook: [{ design: parents[0]!, since: 1, origin: 'base' }] })).toHaveLength(1);
  });
});

describe('an idea', () => {
  it('is legal, a new defense and the same from the same seed; every kind of edit turns up', () => {
    const seen = { coverage: 0, blitzers: 0, comes: 0, lineDrops: 0, zone: 0, man: 0, front: 0 };
    let made = 0;
    for (let k = 0; k < 150; k++) {
      const x = defenseIdeaFrom(parents, parents, `i${k}`, seeded(k), field, on.mutate);
      expect(defenseIdeaFrom(parents, parents, `i${k}`, seeded(k), field, on.mutate)).toEqual(x);
      if (!x) continue;
      made++;
      const { idea, from } = x, roles = deepSeats(base, idea.packageId!);
      expect(isDefenseLegal(idea, base)).toBe(true);
      expect(defenseText(idea)).not.toBe(defenseText(from));
      expect(idea.packageId).toBe(from.packageId);
      expect(decodeDefenseDesign(encodeDefenseDesign(idea)).design).toEqual(idea);
      if (idea.call!.coverage !== from.call!.coverage) seen.coverage++;
      if (idea.call!.blitzers !== from.call!.blitzers) seen.blitzers++;
      idea.men.forEach((m, i) => {
        const was = from.men[i]!, line = roles[i]!.role === 'DL', job = m.duty && m.duty.kind !== was.duty?.kind ? m.duty.kind : null;
        if (job === 'pressure') seen.comes++;
        if (job === 'cover') line ? seen.lineDrops++ : seen.zone++;
        if (job === 'guard' || job === 'watch') seen.man++;
        if (line && m.at && !was.at) seen.front++;
      });
    }
    expect(made).toBeGreaterThan(100);
    for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(0);
  });
  it('crossed: one\'s front and rush, the other\'s coverage, whatever the packages', () => {
    const front = { ...of('def.base.nickel_cover2'), packageId: 'nickel', call: { coverage: 'zone' as const, blitzers: 2 } }, seats = deepSeats(base, 'dime'), s = seats.find((x) => x.role === 'S')!, lb = seats.find((x) => x.role === 'LB')!;
    const back: DefenseDesign = { v: 1, id: 'b', name: '', rev: 0, packageId: 'dime', call: { coverage: 'quarters', blitzers: 0 }, men: seats.map((x) => ({ at: x === s || x === lb ? { x: 4, y: 9 } : null, duty: x === s ? { kind: 'cover', area: 'here' } : null })), areas: { here: { x: 5, y: 12, deep: true } } };
    const x = crossDefenses(front, back, field), mine = deepSeats(base, 'nickel'), first = mine.find((m) => m.role === 'S')!.seat;
    expect(x.packageId).toBe('nickel');
    expect(x.call).toEqual({ coverage: 'quarters', blitzers: 2 });
    expect(x.men[first]!.at).toEqual({ x: 4, y: 9 });
    expect(x.areas![(x.men[first]!.duty as { area: string }).area]).toEqual({ x: 5, y: 12, deep: true });
    for (const m of mine.filter((q) => q.role === 'LB')) expect(x.men[m.seat]!.at).toEqual(front.men[m.seat]!.at);
  });
});

describe('the call', () => {
  const style = { runLean: 0, trust: 1, curiosity: 1, copycat: 1 }, sit = 'late-long', nickel = inPackage('nickel'), odds = new Map(callOptions({ style }, { distance: 10 }, base).map((o) => [callKey(o), o.w]));
  const share = (decisions: TeamStaff['decisions'], book?: DefenseBookEntry[], cfg = on, packageId = 'nickel', calls: ReadonlyMap<string, number> = new Map(), moments: readonly string[] = [], sit0 = sit): Record<string, number> => {
    const out: Record<string, number> = {};
    for (let i = 0; i < 400; i++) { const id = pickDefense({ style, defense: {}, ...(decisions ? { decisions } : {}), ...(book ? { defenseBook: book } : {}) }, { packageId }, sit0, null, odds, calls, moments, (i + 0.5) / 400, () => true, cfg).entry?.design.id ?? OWN; out[id] = (out[id] ?? 0) + 1 / 400; }
    return out;
  };
  it('with no film the book has its share of the snaps, on the package that was sent', () => {
    const s = share(undefined);
    expect(s[OWN]).toBeCloseTo(1 - on.call.share, 1);
    for (const id of Object.keys(s)) if (id !== OWN) expect(nickel.map((d) => d.id)).toContain(id);
    expect(share(undefined, undefined, { ...on, call: { ...on.call, share: 0 } })).toEqual({ [OWN]: expect.closeTo(1, 5) });
  });
  it('a starting defense is called more where it is meant for', () => {
    const here = BASE_DEFENSES.find((b) => b.design.packageId === 'nickel' && b.answers.when.includes(sit))!.design, away = BASE_DEFENSES.find((b) => b.design.packageId === 'nickel' && !b.answers.when.includes(sit))!.design, of = (d: DefenseDesign, offMoment: number): number => share(undefined, [{ design: d, since: 1, origin: 'base' }, { design: { ...away, id: 'def.z', call: here.call! }, since: 1, origin: 'invented' }], { ...on, call: { ...on.call, offMoment } })[d.id] ?? 0;
    expect(of(here, 0.25)).toBeCloseTo(of(here, 1), 2);
    expect(of(away, 0.25)).toBeLessThan(of(away, 1));
  });
  it('the goal line defense is called more at the goal line', () => {
    const short = (moments: readonly string[]): number => share(undefined, undefined, on, 'base43', new Map(), moments, 'late-long')['def.base.goal_line']!;
    expect(short(['goalLine'])).toBeGreaterThan(2 * short([]));
  });
  it('what its coverage saves in a situation is counted once: film that says no more than that adds nothing', () => {
    const d = nickel[0]!, k = callKey(d.call!), cell = evoCell(sit, 'pass', 'nickel'), defense: TeamStaff['defense'] = { [`${k}|p`]: [4000, 0], [`${k}@${sit}`]: [4000, -800], ['man+1|p']: [4000, 0], [`man+1@${sit}`]: [4000, 800] };
    const book: DefenseBookEntry[] = [{ design: d, since: 1, origin: 'invented' }], calls = new Map([[k, 0.2]]);
    const known = (film: Record<string, [number, number]>): number => Array.from({ length: 400 }, (_, i) => pickDefense({ style, defense, defenseBook: book, decisions: { ...film, [evoKey(cell, OWN)]: [4000, 0] } }, { packageId: 'nickel' }, sit, null, odds, calls, [], (i + 0.5) / 400, () => true, on).entry).filter(Boolean).length / 400;
    // (Somebody's man blitz gives up as much more there, so the league's average is what the calls' film says it is.)
    expect(known({ [evoKey(cell, d.id)]: [2000, -400], [evoKey(cell, 'def.other')]: [2000, 400] })).toBeCloseTo(known({}), 1);
  });
  it('film of this situation moves it: beside the call as it is on the same snaps, not against zero', () => {
    const id = nickel[0]!.id, cell = evoCell(sit, 'pass', 'nickel'), film = (d: number, o: number) => ({ [evoKey(cell, id)]: [80, d] as [number, number], [evoKey(cell, OWN)]: [400, o] as [number, number] });
    const none = share(undefined)[id]!;
    expect(share(film(-20, 0))[id]!).toBeGreaterThan(none * 1.5);
    expect(share(film(20, 0))[id] ?? 0).toBeLessThan(none * 0.7);
    // Third and long costs everyone: giving up what the call gives up is no mark against it.
    expect(share(film(20, 100))[id]!).toBeCloseTo(none, 1);
    // Nor with little film of the call itself: a hard situation is no mark against a defense, an easy one none for it.
    for (const epa of [0.4, -0.4]) expect(Math.abs(share({ [evoKey(cell, id)]: [60, 60 * epa], [evoKey(cell, OWN)]: [20, 20 * epa] })[id]! - none)).toBeLessThan(0.02);
  });
  it('what practice showed of an idea counts in the situation it was drawn for, and only there', () => {
    const idea = (at: string): DefenseBookEntry => ({ design: { ...nickel[0]!, id: 'def.x' }, since: 1, origin: 'invented', turns: true, start: 0, drawn: { sit: at, gain: 0.2 } });
    const has = (at: string): number => share(undefined, [...startingBook(0), idea(at)])['def.x']!;
    expect(has(sit)).toBeGreaterThan(2 * has('early-long'));
  });
  it('a copy of a user\'s design, with no coverage of its own, is weighed with the rest', () => {
    const copy: DefenseBookEntry = { design: { ...newDefenseDesign('def.2'), packageId: 'nickel' }, since: 1, origin: 'copied' }, s = share(undefined, [...startingBook(0), copy]);
    expect(s['def.2']!).toBeGreaterThan(0);
    expect(nickel.some((d) => (s[d.id] ?? 0) > 0)).toBe(true);
    expect(share(undefined, [...startingBook(0), copy], on, 'dime')['def.2']).toBeUndefined();
    // One whose owner has said when it is played isn't weighed: never means never.
    const never = { ...copy, use: { often: 0 } } satisfies DefenseBookEntry;
    expect(share(undefined, [...startingBook(0), never])['def.2']).toBeUndefined();
  });
  it('what is known of its coverage against this offense counts for a defense before it has film of its own', () => {
    const d = nickel[0]!, none = share(undefined)[d.id]!, known = (v: number): number => share(undefined, undefined, on, 'nickel', new Map([[callKey(d.call!), v]]))[d.id] ?? 0;
    expect(known(0.1)).toBeGreaterThan(none * 1.5);
    expect(known(-0.1)).toBeLessThan(none * 0.7);
  });
  it('is held to the defenses the league allows', () => {
    expect(pickDefense({ style, defense: {} }, { packageId: 'nickel' }, sit, 0.5, odds, new Map(), [], 0.99, () => false, on).entry).toBeNull();
  });
});

describe('practice', () => {
  it('a defense beside itself is nothing at all; one with nobody in coverage gives up more', () => {
    const w = adaptedWorld(), prep = practicePrep(w.franchise, w.franchise.league.teams[0]!.id, {}, TINY.game), plays = facedPlays(baseBook().map((program) => ({ program, snaps: 1 })));
    const faced = plays.map((p) => ({ sit: 'late-long', playKind: p.playKind, snaps: 1 })), f = { prep, faced, plays, ep: {}, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.7, caller: DEFAULT_CALLER_CONFIG }, aim = { sit: 'late-long', playKind: plays.find((p) => p.program.kind === 'pass')!.playKind };
    const parent = inPackage('nickel')[0]!, seats = deepSeats(base, 'nickel');
    expect(practicePaired(f, aim, parent, { ...parent, id: 'same' }, 5, 0, 6, 0.5)).toEqual([6, 0, 0]);
    const bare: DefenseDesign = { ...parent, id: 'bare', men: parent.men.map((m, i) => (seats[i]!.role !== 'DL' ? { at: null, duty: { kind: 'watch' } } : m)) };
    const [n, diff] = practicePaired(f, aim, bare, parent, 5, 0, 40, 0.5);
    expect(n).toBe(40);
    expect(diff / n).toBeGreaterThan(0.1);
    // In two parts it is the same practice.
    expect(practicePaired(f, aim, bare, parent, 5, 12, 40, 0.5, practicePaired(f, aim, bare, parent, 5, 0, 12, 0.5))).toEqual(practicePaired(f, aim, bare, parent, 5, 0, 40, 0.5));
  }, 60_000);
});

describe('an offseason', () => {
  const w = adaptedWorld(), team = w.franchise.league.teams[0]!.id, year = 5, book = startingBook(1), id = 'def.x.1.0', theirs: DefenseDesign = { ...inPackage('nickel')[0]!, id, call: { coverage: 'sink', blitzers: 1 } };
  const cell = evoCell('early-long', 'pass', 'nickel'), film = (saved: number): TeamStaff['decisions'] => ({ [evoKey(cell, OWN)]: [500, 0], [evoKey(cell, id)]: [200, -200 * saved] });
  const run = (more: Partial<EvoOffseason> = {}, staff: Partial<TeamStaff> = {}, cfg = on) => evolveDefenses({
    staff: { ...w.adapt!.staffs[team]!, defenseBook: book, ...staff, style: { runLean: 0, trust: 1, curiosity: 0, copycat: 1, ...staff.style } }, prep: practicePrep(w.franchise, team, {}, TINY.game), faced: undefined, hits: [], plays: [],
    lore: { [id]: { design: theirs, by: 'other', born: 1, died: null, teams: 1, peakTeams: 1, snaps: 200, turns: true, parent: 'p' } }, played: { other: { [id]: [200, 0, 0, 0, 0, 0] } }, leagueSnaps: 1000, year, seed: 3, rate: 1, ruleChange: false, ep: {}, ecfg: DEFAULT_EPA_CONFIG, mastery: 0.7, names: new Set(), ...more,
  }, cfg);
  it('copies what beats its own on film, with where it came from; not what doesn\'t, nor what few have run', () => {
    const got = run({}, { decisions: film(0.4) });
    expect(got.report.copied).toBe(1);
    expect(got.book.at(-1)).toMatchObject({ origin: 'copied', from: 'other', parent: 'p', since: year, design: { id } });
    expect(run({}, { decisions: film(-0.4) }).report.copied).toBe(0);
    expect(run({ played: { other: { [id]: [5, 0, 0, 0, 0, 0] } } }, { decisions: film(0.4) }).report.copied).toBe(0);
  });
  it('trims the worst on film first, and leaves every package its last few', () => {
    const full = { ...on, copy: { ...on.copy, max: 0 }, book: { ...on.book, max: book.length, keepPackage: 1 } }, extra: DefenseBookEntry = { design: theirs, since: 2, origin: 'invented', turns: true };
    const bad = run({}, { defenseBook: [...book, extra], decisions: film(-0.4) }, full), good = run({}, { defenseBook: [...book, extra], decisions: film(0.4) }, full);
    expect(bad.report.dropped).toBe(1);
    expect(bad.book.map((e) => e.design.id)).not.toContain(id);
    expect(good.book.map((e) => e.design.id)).toContain(id);
    const left = run({}, { defenseBook: [...book, extra] }, { ...full, book: { ...on.book, max: 1, keepPackage: 1 } }).book.map((e) => e.design.packageId);
    expect(new Set(left).size).toBe(left.length);
    expect(left.length).toBe(new Set(parents.map((d) => d.packageId)).size);
  });
  it('ideas: kept past the bar with their parent, their aim and what practice showed, none past a bar nobody clears; the same twice', () => {
    const plays = facedPlays(baseBook().slice(0, 4).map((program) => ({ program, snaps: 1 }))), faced = Object.fromEntries(plays.map((p) => [`early-long|${p.playKind}`, [40, 300, 20, 2, 1, 900] as [number, number, number, number, number, number]]));
    const ideas = (keepMargin: number) => run({ plays, faced }, { style: { runLean: 0, trust: 1, curiosity: 1, copycat: 0 } }, { ...on, book: { ...on.book, max: 99 }, invent: { ...on.invent, snaps: 4, screen: { snaps: 2, margin: 99 }, keepMargin } });
    const all = ideas(-99), kept = all.book.filter((e) => e.origin === 'invented');
    expect(all.report.tried).toBeGreaterThan(0);
    expect(kept).toHaveLength(all.report.tried);
    expect(all.born.map((l) => l.design.id)).toEqual(kept.map((e) => e.design.id));
    for (const e of kept) {
      expect(book.map((b) => b.design.id)).toContain(e.parent);
      expect(e.drawn!.sit).toBe('early-long');
      expect(e.drawn!.gain).toBeCloseTo(-e.practiced![1] / (e.practiced![0] + on.invent.doubtSnaps), 2);
    }
    expect(ideas(-99)).toEqual(all);
    // The league's adaptation speed: twice as fast, more ideas.
    expect(run({ plays, faced, rate: 2 }, { style: { runLean: 0, trust: 1, curiosity: 1, copycat: 0 } }, { ...on, book: { ...on.book, max: 99 }, invent: { ...on.invent, snaps: 4, screen: { snaps: 2, margin: 99 }, keepMargin: -99 } }).report.tried).toBeGreaterThan(all.report.tried);
    expect(ideas(99).report).toMatchObject({ kept: 0 });
    expect(ideas(99).book).toHaveLength(book.length);
  }, 60_000);
  it('one the rules no longer allow goes before a legal one with worse film', () => {
    const no = (x: string, more: Partial<DefenseDesign>): DefenseBookEntry => ({ design: { ...theirs, id: x, ...more }, since: 2, origin: 'invented', turns: true });
    const out = run({}, { defenseBook: [...book, no(id, {}), no('def.gone', { packageId: 'noSuchPackage' })], decisions: film(-0.4) }, { ...on, copy: { ...on.copy, max: 0 }, book: { ...on.book, max: book.length + 1, keepPackage: 1 } });
    expect(out.report.dropped).toBe(1);
    expect(out.book.map((e) => e.design.id)).toContain(id);
    expect(out.book.map((e) => e.design.id)).not.toContain('def.gone');
  });
  it('a gift from the user is left alone', () => {
    const gift: DefenseBookEntry = { design: { ...theirs, id: 'def.1' }, since: 1, origin: 'user' };
    expect(run({}, { defenseBook: [gift, ...book] }).book[0]).toEqual(gift);
  });
});

describe('in the league', () => {
  const w = adaptedWorld(), c = coachingOf(w)!, season = newSeason(w.franchise, TINY), job = weekJobs(w.franchise, season)[0]!;
  it('its defenses are called, filmed beside the call as it is, and every snap replays; off, the film has none of it', () => {
    const play = (enabled: boolean) => playGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseEvo: { ...on, enabled } }, staffs: staffsOf(c, job.home, job.away, season.tape)!, ep: c.ep, log: { season: 1, week: 1 } });
    const r = play(true), wh = r.log!, keys = Object.keys(r.tape.decisions!).filter((k) => k.startsWith('evo@'));
    expect(keys.some((k) => k.endsWith(`|${OWN}`))).toBe(true);
    expect(keys.some((k) => k.includes('|def.base.'))).toBe(true);
    const n = (m: Record<string, TapeLine>): number => Object.values(m).reduce((a, l) => a + l[0], 0), all = n(r.tape.plays);
    expect(keys.reduce((a, k) => a + r.tape.decisions![k]![0], 0)).toBe(all);
    expect(Object.values(r.tape.faced!).reduce((a, m) => a + n(m), 0)).toBe(all);
    for (let i = 0; i < wh.plays.length; i++) if (wh.plays[i]![COL.kind] === 0) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    // A league with no staffs has nobody to hold a book: on or off, its games are the same.
    const plain = (enabled: boolean) => fingerprint(playGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseEvo: { ...on, enabled } } }));
    expect(plain(true)).toBe(plain(false));
    const off = play(false), before = playGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseEvo: undefined as never, ...(DEFAULT_DEFENSE_EVO.enabled ? { defenseEvo: { ...on, enabled: false } } : {}) }, staffs: staffsOf(c, job.home, job.away, season.tape)!, ep: c.ep, log: { season: 1, week: 1 } });
    expect(fingerprint(off)).toBe(fingerprint(before));
    expect(off.tape.faced).toBeUndefined();
    expect(Object.keys(off.tape.decisions ?? {}).filter((k) => k.startsWith('evo@'))).toEqual([]);
  }, 60_000);

  it('where the league\'s defenses don\'t adapt, a staff with no such book isn\'t given one', () => {
    const [h, a] = staffsOf(c, job.home, job.away, season.tape)!, still = { offense: 1, defense: 0 };
    const t = playGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseEvo: on }, staffs: [{ ...h, rates: still }, { ...a, rates: still }], ep: c.ep }).tape;
    expect(t.defDesigns).toBeUndefined();
  }, 60_000);

  it('a gift from the user is played as ever on its package, ahead of the staff\'s own; with the switch off the staff\'s own aren\'t played', () => {
    const [h, a] = staffsOf(c, job.home, job.away, season.tape)!, gift: DefenseBookEntry = { design: { ...inPackage('nickel')[0]!, id: 'def.1', call: { coverage: 'poach', blitzers: 0 } }, since: 1, origin: 'user' };
    const play = (enabled: boolean, book: DefenseBookEntry[]) => playGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseEvo: { ...on, enabled } }, staffs: [h, { ...a, staff: { ...a.staff, defenseBook: book } }], ep: c.ep }).tape;
    const t = play(true, [...startingBook(0), gift]), n = t.defDesigns![job.away]!;
    expect(n['def.1']![0]).toBeGreaterThan(0);
    expect(Object.keys(n).filter((id) => inPackage('nickel').some((d) => d.id === id))).toEqual([]);
    expect(play(false, startingBook(0)).defDesigns).toBeUndefined();
  }, 60_000);

  it('a person\'s own call is his: the package and coverage he names, his gift for that package on it when he picks its card, and nothing of the staff\'s', () => {
    const [h, a] = staffsOf(c, job.home, job.away, season.tape)!, gift: DefenseBookEntry = { design: { ...inPackage('nickel')[0]!, id: 'def.1' }, since: 1, origin: 'user' };
    delete (gift.design as { call?: unknown }).call;
    gift.design.men = gift.design.men.map((m, i) => (i === 9 ? { at: { x: 0, y: 14 }, duty: null } : m));
    const play = (packageId: string, design?: DefenseBookEntry) => {
      const run = startGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseEvo: on }, staffs: [h, { ...a, staff: { ...a.staff, defenseBook: [...startingBook(0), gift] } }], ep: c.ep, log: { season: 1, week: 1 } });
      while (!run.step({ team: 1, defense: { packageId, coverage: 'quarters', blitzers: 1 }, ...(design ? { design } : {}) }).done);
      return run.finish();
    };
    const dime = play('dime').tape, plain = play('nickel').tape, nickel = play('nickel', gift).tape;
    expect(dime.defDesigns?.[job.away]).toBeUndefined();
    expect(dime.defense['quarters+1']![0]).toBeGreaterThan(0);
    // The standard call plays as the standard call: his design waits for its card (J, 2026-12-31).
    expect(plain.defDesigns?.[job.away]).toBeUndefined();
    expect(plain.defense['quarters+1']![0]).toBeGreaterThan(0);
    expect(Object.keys(nickel.defDesigns![job.away]!)).toEqual(['def.1']);
    expect(nickel.defDesigns![job.away]!['def.1']![0]).toBeGreaterThan(0);
  }, 60_000);

  it('a full book of the staff\'s own leaves room for the user\'s designs', () => {
    const team = job.home, st = w.adapt!.staffs[team]!, full = { ...w.adapt!, staffs: { ...w.adapt!.staffs, [team]: { ...st, defenseBook: Array.from({ length: 20 }, (_, i): DefenseBookEntry => ({ design: { ...parents[0]!, id: `def.x.${i}` }, since: 1, origin: 'invented' })) } } };
    const g = giveDefense(full, newDefenseDesign('def.1', 'Mine'), [team], 1);
    expect(g.ok && g.adapt.staffs[team]!.defenseBook!.length).toBe(21);
  });

  it('film goes under the play that was run, checked at the line or not', () => {
    const t = playGame(w.franchise, job.home, job.away, 11, { config: { ...TINY.game, defenseEvo: on }, staffs: staffsOf(c, job.home, job.away, season.tape)!, ep: c.ep }).tape, runs = (m: Record<string, TapeLine>, is: (k: string) => boolean): number => Object.entries(m).reduce((n, [k, l]) => n + (is(k) ? l[0] : 0), 0);
    const kinds = new Map(Object.values(w.adapt!.lore).map((l) => [l.program.id, l.program.kind])), facedRuns = runs(t.plays, (k) => kinds.get(k) === 'run');
    expect(facedRuns).toBeGreaterThan(0);
    expect(runs(t.decisions!, (k) => k.startsWith('evo@') && k.includes(':run:'))).toBe(facedRuns);
  }, 60_000);

  it('the offseason keeps ideas with their playKind and what they were for, the same worked out ahead, and does nothing when off', () => {
    const cfg: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 2, snaps: 2, screen: { snaps: 0, margin: 0 } } }, tape: Tape = emptyTape(), year = w.franchise.clock.year + 1, teams = w.franchise.league.teams.map((t) => t.id);
    const plays = baseBook().slice(0, 4), kinds = facedPlays(plays.map((program) => ({ program, snaps: 1 })));
    for (const p of plays) tape.plays[p.id] = [200, 0, 0, 0, 0, 0];
    tape.faced = Object.fromEntries(teams.map((t) => [t, Object.fromEntries(kinds.map((k) => [facedKey('early-long', k.playKind), [40, 300, 20, 2, 1, 900] as TapeLine]))]));
    // A bar anyone clears, and few snaps: the plumbing, not what is found.
    const evo: DefenseEvoConfig = { ...on, invent: { ...on.invent, maxIdeas: 4, snaps: 2, keepMargin: -99, screen: { snaps: 1, margin: 99 } } };
    const run = (enabled: boolean, memo?: PracticeMemo, only?: string[]) => adaptOffseason(w.franchise, w.adapt!, tape, year, {}, { ...TINY.game, defenseEvo: { ...evo, enabled } }, cfg, { ...(memo ? { practice: memo } : {}), ...(only ? { teams: only } : {}) });
    const a = run(true), book = Object.values(a.adapt.staffs).flatMap((s) => s.defenseBook ?? []), invented = book.filter((e) => e.origin === 'invented' && e.since === year);
    expect(a.report.defenses!.kept).toBeGreaterThan(0);
    expect(invented).toHaveLength(a.report.defenses!.kept);
    for (const e of invented) expect(a.adapt.defenses!.lore[e.design.id]).toMatchObject({ born: year, teams: 1, parent: e.parent, aim: { sit: 'early-long' }, design: { name: expect.stringMatching(/\w/) as string } });
    expect(new Set(invented.map((e) => e.design.name)).size).toBe(invented.length);
    for (const b of BASE_DEFENSES) expect(a.adapt.defenses!.lore[b.design.id]!.teams).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(a.adapt))).toEqual(a.adapt);
    const memo: PracticeMemo = new Map();
    for (const t of teams) run(true, memo, [t]);
    const size = memo.size;
    expect(run(true, memo).adapt).toEqual(a.adapt);
    expect(memo.size).toBe(size);
    const off = run(false);
    expect(off.report.defenses).toBeUndefined();
    expect(off.adapt.defenses).toBeUndefined();
    // The plays the staffs learned are the same either way: their draws are untouched.
    expect(Object.values(a.adapt.staffs).map((s) => s.book)).toEqual(Object.values(off.adapt.staffs).map((s) => s.book));
  }, 120_000);
});
