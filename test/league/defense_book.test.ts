/**
 * The defense book (Q9 part 3a-iii PR 5, #241): per-team books of defense designs, the staff's pick per snap, a design
 * on film picked up by other staffs (and not before), the save round trip, and no change for a league without designs.
 */
import { describe, expect, it } from 'vitest';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, franchiseOf, leagueOf, newSeason, newWorld, replayPlay, stateCheck, weekJobs, worldOf } from '../../src/league';
import { defenseBookEntries, defenseDesignsOf, giveDefenseDesign, newDefenseDesignId, takeBackDefenseDesign, teamsWithDefenseDesign, useDefenseDesign } from '../../src/league/defense_designs';
import { DEFAULT_DEFENSE_USE, giveDefense, defenseBookOf, defenseDesignFor, defenseFilmOf, designsUsed, readDefenseBook, setDesignFor, takeBackDefense, type DefenseBookEntry, type DefenseUse } from '../../src/league/adapt/defense_book';
import { newDefenseDesign, type DefenseDesign } from '../../src/league/adapt/defense_design';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, type AdaptConfig } from '../../src/league/adapt/learn';
import { pickDesign } from '../../src/league/adapt/defense_learn';
import { emptyTape, mergeTape, playGame, startGame, type GameStaff, type Tape, type TapeLine } from '../../src/league/match';
import { staffsOf } from '../../src/league/season';
import type { FranchiseState } from '../../src/franchise/types';
import { smallFranchise } from './fixtures';
import { DEFAULT_DEFENSE_EVO } from '../../src/league/adapt/defense_evo_config';
import { TINY, adaptedWorld, fingerprint } from './stepper_fixtures';

/** The game with the staffs' own whole defenses off (test/league/defense_evo.test.ts has those): this file is about designs a coach drew. */
const GAME = { ...TINY.game, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: false } };

/** Moves two men and gives three jobs; legal under the standard rules. */
function sample(id = 'def.1', packageId?: string): DefenseDesign {
  const d = newDefenseDesign(id, 'Spy and shade');
  d.men[4] = { at: { x: -3, y: 4 }, duty: { kind: 'guard', targetId: 'o2' } };
  d.men[6] = { at: null, duty: { kind: 'watch' } };
  d.men[9] = { at: { x: 0, y: 20 }, duty: { kind: 'cover', area: 'deepMiddle' } };
  return packageId ? { ...d, packageId } : d;
}

const franchise = (seed = 11): FranchiseState => { const w = newWorld(smallFranchise(seed), { adaptive: true }); return franchiseOf(w, w.franchise.league.teams[0]!.id); };

describe('the book: add, list, remove, save', () => {
  it('ids are never reused; a given design is listed per team and in the league; taken back it leaves the books', () => {
    const s0 = franchise();
    const n1 = newDefenseDesignId(s0);
    if (!('id' in n1)) throw new Error(n1.reasons.join());
    const n2 = newDefenseDesignId(n1.state);
    if (!('id' in n2)) throw new Error('no id');
    expect([n1.id, n2.id]).toEqual(['def.1', 'def.2']);
    const [a, b] = s0.league.teams.map((t) => t.id);
    const g = giveDefenseDesign(n2.state, sample('def.2'), [a!, b!]);
    if (!g.ok) throw new Error(g.reasons.join());
    expect(g.teams.sort()).toEqual([a, b].sort());
    expect(defenseBookEntries(g.state, a!).map((e) => [e.design.id, e.origin])).toEqual([['def.2', 'user']]);
    expect(defenseDesignsOf(g.state).map((d) => d.id)).toEqual(['def.2']);
    expect(teamsWithDefenseDesign(g.state, 'def.2')).toEqual([a, b].sort());
    expect(leagueOf(g.state)!.adapt!.defenses!.lore['def.2']).toMatchObject({ user: true, teams: 2, peakTeams: 2 });
    // Given again (edited): replaces in the book, never doubles.
    const g2 = giveDefenseDesign(g.state, { ...sample('def.2'), rev: 1, name: 'Spy v2' }, [a!]);
    if (!g2.ok) throw new Error(g2.reasons.join());
    expect(defenseBookEntries(g2.state, a!).map((e) => e.design.name)).toEqual(['Spy v2']);
    const back = takeBackDefenseDesign(g2.state, 'def.2', [a!, b!]);
    expect(teamsWithDefenseDesign(back, 'def.2')).toEqual([]);
    expect(leagueOf(back)!.adapt!.defenses!.lore['def.2']!.teams).toBe(0);
  });

  it('the book survives a JSON round trip of the save, and every design is read through the codec', () => {
    const s0 = franchise(), [a] = s0.league.teams.map((t) => t.id);
    const g = giveDefenseDesign(s0, sample('def.1', 'nickel'), [a!]);
    if (!g.ok) throw new Error(g.reasons.join());
    const back = JSON.parse(JSON.stringify(g.state)) as FranchiseState;
    expect(defenseBookEntries(back, a!)).toEqual(defenseBookEntries(g.state, a!));
    const book = leagueOf(back)!.adapt!.defenses!;
    expect(readDefenseBook(JSON.parse(JSON.stringify(book)))).toEqual(book);
    // A bad design in the file is dropped, the rest read.
    const spoiled = JSON.parse(JSON.stringify(book)) as { lore: Record<string, { design: unknown }> };
    spoiled.lore['def.9'] = { design: { nope: true } };
    expect(Object.keys(readDefenseBook(spoiled).lore)).toEqual(['def.1']);
    expect(readDefenseBook({ v: 99 })).toEqual({ v: 1, next: 1, lore: {} });
  });

  it('an illegal design is refused with why, and a full book takes no more', () => {
    const s0 = franchise(), [a] = s0.league.teams.map((t) => t.id);
    const bad = sample(); bad.men[2] = { at: { x: 2, y: -3 }, duty: null };
    const r = giveDefenseDesign(s0, bad, [a!]);
    expect(r.ok).toBe(false);
    let s = s0;
    for (let i = 1; i <= 12; i++) { const g = giveDefenseDesign(s, sample(`def.${i}`), [a!]); if (!g.ok) throw new Error(g.reasons.join()); s = g.state; }
    const over = giveDefenseDesign(s, sample('def.13'), [a!]);
    expect(over.ok).toBe(false);
  });
});

describe('a staff picks a design for a snap', () => {
  const entry = (d: DefenseDesign): DefenseBookEntry => ({ design: d, since: 1, origin: 'user' });
  it('the first entry naming the called package, else the first with no package, else none', () => {
    const nickel = sample('def.1', 'nickel'), any = sample('def.2'), base = sample('def.3', 'base');
    expect(defenseDesignFor({}, { packageId: 'nickel' })).toBeNull();
    expect(defenseDesignFor({ defenseBook: [] }, { packageId: 'nickel' })).toBeNull();
    expect(defenseDesignFor({ defenseBook: [entry(any), entry(nickel)] }, { packageId: 'nickel' })).toBe(nickel);
    expect(defenseDesignFor({ defenseBook: [entry(nickel), entry(any)] }, { packageId: 'dime' })).toBe(any);
    expect(defenseDesignFor({ defenseBook: [entry(nickel), entry(base)] }, { packageId: 'dime' })).toBeNull();
  });
});

describe('a snap with a book design', () => {
  const w = adaptedWorld(), c = coachingOf(w)!, season = newSeason(w.franchise, TINY), job = weekJobs(w.franchise, season)[0]!;
  const play = (book: DefenseBookEntry[] | undefined) => {
    const [h, a] = staffsOf(c, job.home, job.away, season.tape)!;
    const away: GameStaff = book === undefined ? a : { ...a, staff: { ...a.staff, defenseBook: book } };
    return playGame(w.franchise, job.home, job.away, 11, { config: GAME, staffs: [h, away], ep: c.ep, log: { season: 1, week: 1 } });
  };
  const e = (d: DefenseDesign): DefenseBookEntry => ({ design: d, since: 1, origin: 'user' });

  it('an empty book (or none) gives no layer and no film: the game is byte for byte the game without it', () => {
    const plain = play(undefined);
    expect(fingerprint(play([]))).toBe(fingerprint(plain));
    expect(plain.tape.defDesigns).toBeUndefined();
    expect(plain.log!.layers.some((t) => t.includes('defenseSpots'))).toBe(false);
    // A design that names a package the defense never calls is never used either.
    expect(fingerprint(play([e(sample('def.1', 'noSuchPackage'))]))).toBe(fingerprint(plain));
  });

  it('a team with a design logs the layer, counts its snaps on the tape, and each row replays bit for bit', () => {
    const r = play([e(sample())]), wh = r.log!;
    const rows = wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0 && wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes('"defenseSpots"'));
    expect(rows.length).toBeGreaterThan(0);
    for (const i of rows) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    expect(r.tape.defDesigns?.[job.away]?.['def.1']?.[0]).toBe(rows.length);
    expect(Object.keys(r.tape.defDesigns!)).toEqual([job.away]);
    expect(fingerprint(play([e(sample())]))).toBe(fingerprint(r));
    expect(fingerprint(r)).not.toBe(fingerprint(play(undefined)));
  });

  it('a design with its own coverage is filmed and logged as that coverage, not the call it stood in for', () => {
    const d: DefenseDesign = { ...sample('def.1', 'nickel'), call: { coverage: 'poach', blitzers: 2 } }, r = play([e(d)]), wh = r.log!, n = r.tape.defDesigns![job.away]!['def.1']![0];
    expect(n).toBeGreaterThan(0);
    expect(r.tape.defense['poach+2']![0]).toBeGreaterThanOrEqual(n);
    for (let i = 0; i < wh.plays.length; i++) if (wh.plays[i]![COL.kind] === 0) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
  });

  it('the tape merges (a game, a season) and film reads it', () => {
    const r = play([e(sample())]);
    const two = mergeTape(r.tape, r.tape);
    expect(defenseFilmOf(two, 'def.1')).toBe(2 * defenseFilmOf(r.tape, 'def.1'));
    expect(defenseFilmOf(emptyTape(), 'def.1')).toBe(0);
  });
});

/** The season's film as if the design had been played `snaps` times by `owner` (the rest of the league quiet). */
function filmOf(id: string, owner: string, snaps: number): Tape {
  const t = emptyTape();
  t.plays['x'] = [1000, 0, 0, 0, 0, 0] as TapeLine;
  t.defDesigns = { [owner]: { [id]: [snaps, 0, 0, 0, 0, 0] as TapeLine } };
  return t;
}

describe('on film: other teams pick a design up, once it is', () => {
  const s0 = franchise(), teams = s0.league.teams.map((t) => t.id), owner = teams[2]!;
  const g = giveDefenseDesign(s0, sample('def.1'), [owner]);
  if (!g.ok) throw new Error(g.reasons.join());
  const world = worldOf(g.state), a0 = world.adapt!;
  // Every staff as copy-happy as can be: the mechanism, not the odds.
  const staffs = Object.fromEntries(Object.entries(a0.staffs).map(([t, s]) => [t, { ...s, style: { ...s.style, copycat: 1 } }]));
  const cfg: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 0 } };
  const run = (tape: Tape) => adaptOffseason(world.franchise, { ...a0, staffs }, tape, world.franchise.clock.year + 1, {}, { ...DEFAULT_LEAGUE_SIM_CONFIG.game, defenseEvo: GAME.defenseEvo }, cfg).adapt;
  const holders = (a: ReturnType<typeof run>) => Object.values(a.staffs).filter((s) => s.defenseBook?.some((e) => e.design.id === 'def.1')).map((s) => s.teamId);

  it('not before: a design with less film than the proof is picked up by nobody', () => {
    const a = run(filmOf('def.1', owner, 3));
    expect(holders(a)).toEqual([owner]);
    expect(a.defenses!.lore['def.1']).toMatchObject({ teams: 1, snaps: 3 });
    expect(run(emptyTape()).staffs[teams[0]!]!.defenseBook).toBeUndefined();
  });

  it('on film: the other staffs copy it (the same design, from its owner), the owner keeps it as given', () => {
    const a = run(filmOf('def.1', owner, 300));
    const got = holders(a);
    expect(got.length).toBeGreaterThan(1);
    for (const t of got.filter((x) => x !== owner)) {
      const e = a.staffs[t]!.defenseBook!.find((x) => x.design.id === 'def.1')!;
      expect(e).toMatchObject({ origin: 'copied', from: owner });
      expect(e.design).toEqual(sample('def.1'));
    }
    expect(a.staffs[owner]!.defenseBook![0]!.origin).toBe('user');
    expect(a.defenses!.lore['def.1']).toMatchObject({ user: true, snaps: 300, teams: got.length, peakTeams: got.length });
    expect(defenseBookOf(a).next).toBe(2);
    // Deterministic: the same film gives the same books.
    expect(holders(run(filmOf('def.1', owner, 300)))).toEqual(got);
  });

  it('a design the next season\'s rules make illegal is not copied', () => {
    const ruled = adaptOffseason(world.franchise, { ...a0, staffs }, filmOf('def.1', owner, 300), world.franchise.clock.year + 1, { formationRules: { rules: { offside: 'off', maxMen: 3 } } }, { ...DEFAULT_LEAGUE_SIM_CONFIG.game, defenseEvo: GAME.defenseEvo }, cfg).adapt;
    expect(holders(ruled)).toEqual([owner]);
  });
});

describe('a league without defense designs is untouched', () => {
  it('the offseason adds nothing to the adapt state (same keys, no book on any staff)', () => {
    const w = adaptedWorld(), a = w.adapt!;
    expect(a.defenses).toBeUndefined();
    expect(Object.values(a.staffs).every((s) => s.defenseBook === undefined)).toBe(true);
    const out = adaptOffseason(w.franchise, a, emptyTape(), w.franchise.clock.year + 1, w.rules, GAME, DEFAULT_ADAPT_CONFIG).adapt;
    expect('defenses' in out).toBe(false);
    expect(Object.values(out.staffs).every((s) => !('defenseBook' in s))).toBe(true);
  });
});

describe('a design its owner has said when to use', () => {
  const entry = (d: DefenseDesign, use?: DefenseUse): DefenseBookEntry => ({ design: d, since: 1, origin: 'user', ...(use ? { use } : {}) });
  const sit = { down: 3, distance: 8 }, call = { packageId: 'nickel' };
  /** How often each design comes up over many snaps (`-`: the call is left). */
  const often = (book: DefenseBookEntry[], at = sit, c = call): Record<string, number> => {
    const n: Record<string, number> = {}, N = 4000;
    for (let s = 1; s <= N; s++) { const id = setDesignFor({ defenseBook: book }, c, at, s * 7919)?.design.id ?? '-'; n[id] = (n[id] ?? 0) + 1 / N; }
    return n;
  };

  it('gets its share of the calls it fits, and none of the others', () => {
    const book = [entry(sample('def.1', 'nickel'), { downs: [3], toGo: ['long'], often: 0.25 })];
    expect(often(book)['def.1']).toBeCloseTo(0.25, 1);
    for (const [at, c] of [[{ down: 2, distance: 8 }, call], [{ down: 3, distance: 6 }, call], [sit, { packageId: 'dime' }]] as const) expect(often(book, at, c)).toEqual({ '-': expect.closeTo(1, 6) });
    expect(setDesignFor({ defenseBook: book }, call, sit, 1, () => false)).toBeNull();
    expect(often([entry(sample('def.1'), { often: 0 })])['def.1']).toBeUndefined();
  });

  it('designs asking for more than every snap share it out, and leave none', () => {
    const n = often([entry(sample('def.1'), { often: 1 }), entry(sample('def.2', 'nickel'), { often: 1 })]);
    expect(n['def.1']).toBeCloseTo(0.5, 1);
    expect(n['def.2']).toBeCloseTo(0.5, 1);
    expect(n['-']).toBeUndefined();
  });

  it('one nobody has set is chosen as before, among those nobody has set, on the calls left', () => {
    const old = sample('def.2'), book = [entry(sample('def.1', 'nickel'), { often: 0.25 }), entry(old)];
    expect(defenseDesignFor({ defenseBook: book }, call)).toBe(old);
    const used = designsUsed({ defenseBook: book }, ['nickel', 'dime'], 4);
    expect(used).toEqual({ 'def.1': { min: 0.25, max: 0.25, on: ['nickel'] }, 'def.2': { min: 0.75, max: 1, on: ['nickel', 'dime'] } });
  });

  it('what is set stays through an edit, a save and the coach\'s offseason, and it can be taken out whoever put it in', () => {
    const s0 = franchise(), me = s0.userTeamId!, g = giveDefenseDesign(s0, sample(), [me]);
    if (!g.ok) throw new Error(g.reasons.join());
    expect(defenseBookEntries(g.state, me)[0]!.use).toBeUndefined();
    const use: DefenseUse = { downs: [3], often: 0.5 }, set = useDefenseDesign(g.state, 'def.1', use), again = giveDefenseDesign(set, { ...sample(), rev: 1 }, [me]);
    if (!again.ok) throw new Error(again.reasons.join());
    expect(defenseBookEntries(JSON.parse(JSON.stringify(again.state)) as FranchiseState, me)[0]).toMatchObject({ use, design: { rev: 1 } });
    // One the staff copied off film, then set by its owner: his, so the coach never weighs it, and he can take it out.
    const copied = { ...entry(sample(), use), origin: 'copied' as const };
    const st = { ...leagueOf(set)!.adapt!.staffs[me]!, defenseBook: [copied] };
    expect(pickDesign(st, call, { x: 1 }, 0.99, () => true)).toEqual({ design: null, entry: null, chose: false });
    const a = leagueOf(set)!.adapt!, held = { ...a, staffs: { ...a.staffs, [me]: st } };
    expect(takeBackDefense(held, 'def.1', [me]).staffs[me]!.defenseBook).toEqual([copied]);
    expect(takeBackDefense(held, 'def.1', [me], me).staffs[me]!.defenseBook).toEqual([]);
  });
});

describe('a design your staff drew, touched by you', () => {
  const w = adaptedWorld(), a = w.adapt!, me = Object.keys(a.staffs)[0]!;
  const own: DefenseBookEntry = { design: sample('def.9', 'nickel'), since: 1, origin: 'invented', practiced: [90, -9, 40], turns: true };
  const after = (d: DefenseDesign) => { const r = giveDefense({ ...a, staffs: { ...a.staffs, [me]: { ...a.staffs[me]!, defenseBook: [own] } } }, d, [me], 2, undefined, me); if (!r.ok) throw new Error(r.reasons.join()); return r.adapt.staffs[me]!.defenseBook![0]!; };
  it('renamed it is still the staff\'s; put with another package or redrawn it is yours, at a new one\'s share, never on every call', () => {
    expect(after({ ...own.design, name: 'Mine now' })).toEqual({ ...own, design: { ...own.design, name: 'Mine now' } });
    expect(after({ ...own.design, packageId: 'dime' })).toMatchObject({ origin: 'user', use: DEFAULT_DEFENSE_USE.fresh, turns: true });
    const moved = after({ ...own.design, men: own.design.men.map((m, i) => (i === 5 ? { at: { x: 1, y: 6 }, duty: null } : m)) });
    expect(moved).toMatchObject({ origin: 'user', use: DEFAULT_DEFENSE_USE.fresh });
    expect(moved.turns).toBeUndefined();
  });
});

describe('a defense you call yourself', () => {
  const w = adaptedWorld(), c = coachingOf(w)!, season = newSeason(w.franchise, TINY), job = weekJobs(w.franchise, season)[0]!;
  const run = (book: DefenseBookEntry[]) => {
    const [h, a] = staffsOf(c, job.home, job.away, season.tape)!;
    return startGame(w.franchise, job.home, job.away, 11, { config: TINY.game, staffs: [h, { ...a, staff: { ...a.staff, defenseBook: book } }], ep: c.ep, log: { season: 1, week: 1 } });
  };
  const mine: DefenseBookEntry = { design: sample(), since: 1, origin: 'user' }, defense = { packageId: 'nickel', coverage: 'cover3', blitzers: 0 } as const;
  const at = (r: ReturnType<typeof run>, more: object) => { const p = r.peek({ team: 1, ...more }); if (p?.kind !== 'snap') throw new Error('no snap'); return p.snap.config; };
  const spots = (x: ReturnType<typeof at>) => x.formation.defenseSpots;
  /** The first snap the away team defends. */
  const ready = (book: DefenseBookEntry[]) => { const r = run(book); for (let i = 0; i < 60; i++) { const p = r.peek(); if (p?.kind === 'snap' && p.snap.offense === 0) return r; r.step(); } throw new Error('no snap'); };

  it('a standard call plays as the standard call; the design you pick goes on it; the staff\'s own call keeps its book', () => {
    const r = ready([mine]), none = ready([]);
    expect(spots(at(r, {}))).not.toBeNull();
    expect(at(r, { defense })).toEqual(at(none, { defense }));
    const picked = at(r, { defense, design: mine });
    expect(spots(picked)?.[4]).toEqual({ x: -3, y: 4 });
    expect(picked.defense.coverage).toBe('cover3');
    const s = r.step({ team: 1, defense, design: mine });
    expect(s!.override!.applied).toContain('design');
  });

  it('a design the rules don\'t allow is left off, and said to be', () => {
    const bad = sample(); bad.men[2] = { at: { x: 2, y: -3 }, duty: null };
    const s = ready([]).step({ team: 1, defense, design: { design: bad } });
    expect(s!.override!.ignored).toContain('design');
  });
});

describe('yards to go are read as the scoreboard says them', () => {
  it('3.3 to go is 3rd and 3: a design set for 1 to 3 is played', () => {
    const e: DefenseBookEntry = { design: sample(), since: 1, origin: 'user', use: { toGo: ['short'], often: 1 } };
    expect(setDesignFor({ defenseBook: [e] }, { packageId: 'nickel' }, { down: 3, distance: 3.3 }, 5)).toBe(e);
    expect(setDesignFor({ defenseBook: [e] }, { packageId: 'nickel' }, { down: 3, distance: 3.6 }, 5)).toBeNull();
  });
});
