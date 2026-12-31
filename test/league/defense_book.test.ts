/**
 * The defense book (Q9 part 3a-iii PR 5, #241): per-team books of defense designs, the staff's pick per snap, a design
 * on film picked up by other staffs (and not before), the save round trip, and no change for a league without designs.
 */
import { describe, expect, it } from 'vitest';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, franchiseOf, leagueOf, newSeason, newWorld, replayPlay, stateCheck, weekJobs, worldOf } from '../../src/league';
import { defenseBookEntries, defenseDesignsOf, giveDefenseDesign, newDefenseDesignId, takeBackDefenseDesign, teamsWithDefenseDesign } from '../../src/league/defense_designs';
import { defenseBookOf, defenseDesignFor, defenseFilmOf, readDefenseBook, type DefenseBookEntry } from '../../src/league/adapt/defense_book';
import { newDefenseDesign, type DefenseDesign } from '../../src/league/adapt/defense_design';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, type AdaptConfig } from '../../src/league/adapt/learn';
import { emptyTape, mergeTape, playGame, type GameStaff, type Tape, type TapeLine } from '../../src/league/match';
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
