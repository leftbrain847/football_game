/**
 * New plays in a league that runs itself (src/league/adapt/concept.ts; J, 2026-12-26): the engine's added plays
 * (`next.pb`) as programs a staff can hold, call, log, replay and reach by mutation.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, NEXT_ALL_ON, deepMerge, resolveConfig, runPlay, type CustomRule, type GameConfig, type PlayState } from '../../engine/src';
import { PB_PLAYS } from '../../engine/src/config/next/pb';
import { generateFranchise } from '../../src/franchise';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, gameSeed, isKickRow, newSeason, newWorld, nextWeekGames, playGame, replayPlay, setRules, simYears, stateCheck, staffsOf, type LeagueWorld } from '../../src/league';
import { DEFAULT_NEW_PLAYS, conceptLegal, conceptProgram, conceptTypeOf, mutateConcept, toConcept } from '../../src/league/adapt/concept';
import { familyOf } from '../../src/league/adapt/family';
import { programLegal, viewOfProgram } from '../../src/league/adapt/legality/view';
import { familyLabel } from '../../src/league/insight/labels';
import { DEFAULT_MUTATE_CONFIG, ideaFrom, mutateOnce } from '../../src/league/adapt/mutate';
import { baseBook, callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from '../../src/league/adapt/program';
import { playPriors, type TeamStaff } from '../../src/league/adapt/staff';
import { seeded } from '../../src/teams';
import { SMALL, smallFranchise } from './fixtures';

/** The league's rules as every league game has them: New plays on. */
const ON: GameConfig = deepMerge(DEFAULT_GAME_CONFIG, NEXT_ALL_ON);
const IDS = PB_PLAYS.map((e) => e.id);
const programOf = (id: string): PlayProgram => conceptProgram(PB_PLAYS.find((e) => e.id === id)!, `t.${id}`, id);

/** One snap of a program (or of an engine play by id) from the same seed and spot. */
function snap(base: GameConfig, seed: number, p: PlayProgram | string): PlayState {
  const config = typeof p === 'string' ? resolveConfig(base) : resolveConfig(base, compileProgram(p, 1, seed));
  const inputs = typeof p === 'string' ? callInputs(p) : callInputs(p.id, carrierIdOf(p), motionsOf(p));
  return runPlay({ config, setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs, log: false }).state;
}
const where = (s: PlayState): string => JSON.stringify([s.tick, s.ball, s.disks.map((d) => [d.id, d.pos.x, d.pos.y])]);

describe('new plays as programs', () => {
  it('each compiles to the engine\'s own play and runs to a resolved snap, the same snap the engine\'s entry plays', () => {
    for (const id of IDS) {
      const p = programOf(id), e = PB_PLAYS.find((x) => x.id === id)!;
      const layer = compileProgram(p, 1, 7) as { next: { pb: { entries: typeof PB_PLAYS } }; plays: { entries: typeof PB_PLAYS } };
      const def = layer.next.pb.entries[0]!;
      // The engine's design, untouched: its option, carry, screen or shot.
      expect({ option: def.option, wide: def.wide, screen: def.screen, shot: def.shot, optionRunId: def.optionRunId }, id).toEqual({ option: e.option, wide: e.wide, screen: e.screen, shot: e.shot, optionRunId: e.optionRunId });
      expect(def.id).toBe(p.id);
      expect(layer.plays.entries[0]).toEqual(def);
      for (const seed of [3, 11, 29]) {
        const mine = snap(ON, seed, p), engine = snap(ON, seed, id);
        expect(mine.phase, id).toBe('resolved');
        expect(where(mine), `${id} seed ${seed}`).toBe(where(engine));
        // It played as what it is.
        const type = conceptTypeOf(e);
        if (type === 'wide') expect(mine.wide, id).toBeDefined();
        if (type === 'screen') expect(mine.screen, id).toBeDefined();
        if (type === 'option') expect(mine.option, id).toBeDefined();
      }
    }
  });

  it('is its own family, and legal only where the league has New plays on', () => {
    expect(familyOf(programOf('jetSweep'))).toBe('run:jet_sweep');
    expect(familyOf(programOf('rbScreen'))).toBe('pass:screen_back');
    expect(familyOf(programOf('rpoStick'))).toBe('pass:rpo');
    for (const id of IDS) {
      const p = programOf(id);
      expect(programLegal(p, ON), id).toBe(true);
      expect(programLegal(p, DEFAULT_GAME_CONFIG), id).toBe(false);
    }
    expect(familyLabel(familyOf(programOf('endAround')))).toBe('End-around');
    expect(familyLabel('pass:screen_tunnel')).toBe('Tunnel screen');
    // The rules read a receiver carry's carrier as the receiver.
    expect(viewOfProgram(programOf('jetSweep'), ON).men.find((m) => m.carries)?.role).toBe('WR');
    expect(viewOfProgram(programOf('readOption'), ON).men.find((m) => m.carries)?.role).toBe('RB');
    // Played where they are off (a person's game with New plays switched off), one still resolves: its plain run or pass.
    for (const id of IDS) expect(snap(DEFAULT_GAME_CONFIG, 5, programOf(id)).phase, id).toBe('resolved');
    // Benched where they are off: kept in the book, never called.
    const book = [...baseBook(), programOf('jetSweep')].map((program) => ({ program, mastery: 1, since: 0, origin: 'base' as const }));
    const staff = { book, style: { runLean: 0, trust: 1, curiosity: 1, copycat: 1 } } as Pick<TeamStaff, 'book' | 'style'>;
    const sit = { down: 1, distance: 10, yardsToGoal: 60 };
    expect(playPriors(staff, sit, DEFAULT_GAME_CONFIG).at(-1)).toBe(0);
    expect(playPriors(staff, sit, ON).at(-1)).toBeGreaterThan(0);
  });

  it('a book from before them loads and plays exactly as before', () => {
    const old = JSON.parse(JSON.stringify(baseBook())) as PlayProgram[];
    for (const p of old) {
      expect(p.concept).toBeUndefined();
      const layer = compileProgram(p, 0.6, 5) as Record<string, unknown>;
      // No new-play layer, and the same layer whether New plays are on in the league or not.
      expect(layer['next']).toBeUndefined();
      expect(programLegal(p, ON)).toBe(programLegal(p, DEFAULT_GAME_CONFIG));
    }
    // With the league's New plays off (or the switch off) an idea is drawn exactly as before: the same draws, no concept.
    const off = { ...DEFAULT_MUTATE_CONFIG, newPlays: { ...DEFAULT_NEW_PLAYS, enabled: false } }, { newPlays: _none, ...before } = DEFAULT_MUTATE_CONFIG;
    for (let s = 1; s <= 40; s++) {
      const a = ideaFrom(old, seeded(s), before, ON), b = ideaFrom(old, seeded(s), off, ON), c = ideaFrom(old, seeded(s), DEFAULT_MUTATE_CONFIG, DEFAULT_GAME_CONFIG);
      expect(b).toEqual(a);
      expect(c).toEqual(a);
      expect(a?.concept).toBeUndefined();
    }
  });
});

describe('new plays as ideas', () => {
  it('mutation reaches every one of them from the standard book, and never makes one the league cannot run', { timeout: 120_000 }, () => {
    const parents = baseBook(), reached = new Set<string>();
    let made = 0;
    for (let s = 1; s <= 600; s++) {
      const q = ideaFrom(parents, seeded(s), DEFAULT_MUTATE_CONFIG, ON);
      if (!q?.concept) continue;
      made++;
      reached.add(q.concept.play);
      expect(conceptLegal(q, ON), JSON.stringify(q.concept)).toBe(true);
      expect(programLegal(q, ON)).toBe(true);
      if (made % 10 === 0) expect(snap(ON, s, { ...q, id: `x.${s}` }).phase).toBe('resolved');
    }
    expect([...reached].sort()).toEqual([...IDS].sort());
    // About `chance` of the edits: a minority of ideas.
    expect(made).toBeGreaterThan(60);
    expect(made).toBeLessThan(300);
  });

  it('a new play mutates into its neighbours (side, carrier, sibling, routes, roles), always one the league can run', { timeout: 120_000 }, () => {
    const seen = new Set<string>();
    for (const id of IDS) {
      let p = programOf(id);
      const rand = seeded(IDS.indexOf(id) + 100);
      for (let i = 0; i < 60; i++) {
        p = mutateOnce(p, rand, DEFAULT_MUTATE_CONFIG, ON);
        expect(p.concept, id).toBeDefined();
        expect(programLegal(p, ON), `${id} after ${i + 1} edits`).toBe(true);
        seen.add(`${p.concept!.play}${p.concept!.slot ? `@${p.concept!.slot}` : ''}${p.run ? `/${p.run.side}` : ''}`);
        if (i % 12 === 0) expect(snap(ON, i + 1, p).phase).toBe('resolved');
      }
    }
    // A jet sweep found its way to the other side and to another man.
    expect([...seen].some((k) => k.startsWith('jetSweep@'))).toBe(true);
    expect(seen.has('jetSweep/weak') || [...seen].some((k) => /^jetSweep@.\/weak$/.test(k))).toBe(true);
    // Where they are off it is left alone.
    const jet = programOf('jetSweep');
    expect(mutateOnce(jet, seeded(1), DEFAULT_MUTATE_CONFIG, DEFAULT_GAME_CONFIG)).toBe(jet);
    expect(toConcept(baseBook()[0]!, seeded(1), DEFAULT_GAME_CONFIG)).toBeNull();
    expect(mutateConcept(jet, 0.1, seeded(1), ON, 4).run!.side).toBe('weak');
  });
});

describe('new plays in league games', () => {
  it('a logged league snap of each replays bit for bit from the warehouse alone', { timeout: 240_000 }, () => {
    const w = newWorld(generateFranchise(2027), { adaptive: true });
    // Two staffs whose whole book is the new plays, so every snap of the game is one.
    for (const st of Object.values(w.adapt!.staffs)) st.book = IDS.map((id) => ({ program: conceptProgram(PB_PLAYS.find((e) => e.id === id)!, `base.${id}`, id), mastery: 0.8, since: 0, origin: 'base' as const }));
    const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG), g = nextWeekGames(s)[0]!;
    const game = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, clock: { quarterSeconds: 420 } } };
    const r = playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape)!, ep: coachingOf(w)!.ep, log: { season: s.year, week: 1 } });
    const wh = r.log!, called = new Set<string>();
    for (let i = 0; i < wh.plays.length; i++) {
      const row = wh.plays[i]!;
      if (isKickRow(row)) continue;
      const prog = wh.programs[row[COL.program]!]!;
      if (prog.kind === 'program' && prog.program.concept) called.add(prog.program.concept.play);
      const { state } = replayPlay(wh, i);
      expect(state.phase).toBe('resolved');
      expect(state.tick, `play ${i} ticks`).toBe(row[COL.ticks]);
      expect(stateCheck(state), `play ${i} final state`).toBe(row[COL.check]);
    }
    expect([...called].sort()).toEqual([...IDS].sort());
    // The families on the log are what they are.
    expect(wh.families).toEqual(expect.arrayContaining(['run:jet_sweep', 'run:read_option', 'pass:screen_back', 'pass:rpo', 'pass:shot']));
  });
});

/**
 * The proof (J, 2026-12-26: "if x truly drives y and y truly drives a meaningful change to epa then x should be found
 * … have plays designed around it"). A house rule pays 3 points when a designed run ends in a wide receiver's hands;
 * nobody is told anything and every book is the standard one. J's test (2026-12-28): two small leagues, looked at after
 * 5, 7 and 10 seasons; a meaningful change in what they call by any of those is a pass, so it stops at the first look
 * that shows one. Measured (8 teams, 2-minute quarters): receiver carries 0% of snaps in season 1 → 80% and 84% in
 * season 5. A league without the rule holds none after two.
 */
describe('a rule that pays for a new play gets it found', () => {
  /** What the test looks for. `change`: how much more of the calls, beside the league's own first season. */
  const FOUND = { leagues: [11, 12], looks: [5, 7, 10], change: 0.1, standardSeasons: 2 };
  const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } };
  const PAYS: CustomRule = { name: 'Receiver carries pay', when: [{ id: 'run' }, { id: 'carrierIs', role: 'WR' }], then: { id: 'offensePoints', n: 3 } };
  const CARRIES = new Set(['run:jet_sweep', 'run:end_around', 'run:reverse']);
  /** The share of the last season's snaps that were receiver carries (from the film; the programs from the lore). */
  function carryShare(w: LeagueWorld): number {
    let all = 0, mine = 0;
    for (const [pid, l] of Object.entries(w.history[w.history.length - 1]!.tape.plays)) {
      all += l[0];
      const p = w.adapt!.lore[pid]?.program;
      if (p?.concept && CARRIES.has(familyOf(p))) mine += l[0];
    }
    return +(mine / (all || 1)).toFixed(3);
  }
  const leagueOf = (seed: number, rules: object): LeagueWorld => setRules(newWorld(smallFranchise(seed), { adaptive: true }), rules);

  it.each(FOUND.leagues)('league %i calls receiver carries once a rule pays for them', { timeout: 1_800_000 }, (seed) => {
    const curve: number[] = [];
    let w = leagueOf(seed, { customRules: { list: [PAYS] } }), found = false;
    for (const look of FOUND.looks) {
      w = simYears(w, look - curve.length, CFG, (x) => curve.push(carryShare(x)));
      found = curve.at(-1)! - curve[0]! >= FOUND.change;
      if (found) break;
    }
    console.log(`league ${seed}: receiver carries by season ${curve.join(', ')}`);
    // Season 1 is the standard book: nobody holds one until an offseason's ideas.
    expect(curve[0]).toBe(0);
    expect(found, `receiver carries by season: ${curve.join(', ')}`).toBe(true);
  });

  it('a standard league calls none', { timeout: 1_800_000 }, () => {
    const curve: number[] = [];
    simYears(leagueOf(FOUND.leagues[0]!, {}), FOUND.standardSeasons, CFG, (x) => curve.push(carryShare(x)));
    expect(curve.at(-1)).toBe(0);
  });
});
