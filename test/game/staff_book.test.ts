/**
 * Your play picker in a franchise game is your staff's book (Q4, src/game/staff_book.ts): the same book its caller
 * calls from in the sim, in its order for the situation, each card a call the league's run takes (`LeagueGame.bookId`),
 * its plays invented over the seasons included, and a play you call from it is a row that replays bit for bit.
 */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, DEFAULT_GAME_CONFIG, step, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import { COL, replayPlay, startJob, stateCheck } from '../../src/league';
import { playWeights, TRY_SITUATION, type TeamStaff } from '../../src/league/adapt/staff';
import { isRefused, LeagueGame, TakenInputs, type YourLineup } from '../../src/game/league_game';
import { bookPickerId, bookPrograms, callableEntries, DEFAULT_STAFF_BOOK, staffBookPlays, teamWords } from '../../src/game/staff_book';
import { situationOfGame } from '../../src/game/staff_calls';
import { programLegal } from '../../src/league/adapt/legality/view';
import type { GameState } from '../../src/game/session';
import { parityGames } from '../league/stepper_fixtures';

const games = parityGames();
const game = (n: string) => games.find((g) => g.name === n)!;

/** The screen's view of a snap's situation (what the picker reads). */
const at = (down: number, distance: number, yardsToGoal: number, tryOn = false): Pick<GameState, 'series' | 'try'> =>
  ({ series: { drive: { down, distance, yardsToGoal } }, ...(tryOn ? { try: { option: { points: 2 } } } : {}) }) as unknown as Pick<GameState, 'series' | 'try'>;

/**
 * The game these tests sit in: the first adaptive game whose staff (yours, the home team's) has invented a pass play one
 * season in, found by search rather than pinned, so the tests keep their subject when the league's play changes the
 * staffs' inventions (AW-7, 2026-12-19: with the spot rule on, 'adaptive 0' invents one run play and no pass play).
 */
let picked: string | undefined;
function inventsPass(): string {
  return (picked ??= games.filter((g) => g.name.startsWith('adaptive ')).find((g) =>
    new LeagueGame(startJob(g.ctx, g.job)).yourStaff()?.book.some((e) => e.origin === 'invented' && e.program.kind === 'pass'))?.name
    ?? fail('no adaptive game has a staff that invented a pass play'));
}
const fail = (why: string): never => { throw new Error(why); };

function setup(name = inventsPass()): { lg: LeagueGame; staff: TeamStaff; engine: Set<string>; labels: (id: string) => string | undefined } {
  const lg = new LeagueGame(startJob(game(name).ctx, game(name).job));
  const staff = lg.yourStaff()!;
  const base = lg.view().base, engine = new Set(base.plays.entries.map((p) => p.id));
  return { lg, staff, engine, labels: (id) => base.plays.entries.find((p) => p.id === id)?.label };
}

/** Run a lined-up snap as the screen's frame loop does (the call at tick 0, then a snap and a throwaway), its inputs taken down. */
function playLocally(l: YourLineup): { state: PlayState; events: SimEvent[]; taken: TakenInputs } {
  const cfg = l.snap.config, taken = new TakenInputs();
  taken.begin();
  const call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
  let curr = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state;
  let pending: PlayerInput[] = [call];
  const events: SimEvent[] = [];
  const script: Record<number, PlayerInput[]> = { 8: [{ type: 'snap' }], 40: [{ type: 'throwAway' }] };
  for (let guard = 0; curr.phase !== 'resolved' && guard < 5000; guard++) {
    pending.push(...(script[curr.tick] ?? []));
    taken.add(curr.tick, pending);
    curr = step(curr, pending, cfg);
    pending = [];
    events.push(...curr.events);
  }
  return { state: curr, events, taken };
}

describe('your picker is your staff\'s book', () => {
  it('has every play in the book and nothing else, each one a call the run takes', () => {
    const { lg, staff, engine, labels } = setup();
    // One season in, this staff has invented plays (every one legal under the league's rules).
    expect(staff.book.some((e) => e.origin === 'invented')).toBe(true);
    expect(staff.book.every((e) => programLegal(e.program, lg.view().base))).toBe(true);
    const list = staffBookPlays(staff, at(1, 10, 75), lg.view().base, engine, labels);
    expect(list.map((p) => p.entry.program.id).sort()).toEqual(staff.book.map((e) => e.program.id).sort());
    for (const p of list) expect(lg.bookId(p.pickerId), p.pickerId).toBe(p.entry.program.id);
    // Standard plays keep the engine's ids and names; the rest are their programs.
    for (const p of list) {
      if (p.entry.origin === 'base') expect([p.pickerId, p.label]).toEqual([p.entry.program.id.slice(5), labels(p.entry.program.id.slice(5))]);
      else expect(p.pickerId).toBe(p.entry.program.id);
    }
    expect(bookPrograms(staff, lg.view().base, engine).map((d) => d.program.id).sort()).toEqual(list.filter((p) => p.entry.origin !== 'base').map((p) => p.pickerId).sort());
  });

  it('is ordered by the staff\'s own odds in the situation (its tendencies and its film)', () => {
    const { lg, staff, engine, labels } = setup();
    const base = lg.view().base;
    for (const g of [at(1, 10, 75), at(3, 2, 40), at(3, 12, 60), at(2, 5, 8), at(1, 3, 3, true)]) {
      const list = staffBookPlays(staff, g, base, engine, labels);
      const { sit, sk } = situationOfGame(g);
      const w = playWeights(staff, sit, base, undefined, sk);
      for (const p of list) expect(p.share).toBe(w[staff.book.indexOf(p.entry)]);
      for (let i = 1; i < list.length; i++) expect(list[i - 1]!.share).toBeGreaterThanOrEqual(list[i]!.share);
      expect(list.reduce((a, p) => a + p.share, 0)).toBeCloseTo(1, 6);
    }
    // A try is its own situation, as the staff's caller reads it.
    expect(situationOfGame(at(1, 3, 3, true)).sk).toBe(TRY_SITUATION);
    // Short yardage and long yardage aren't called the same way.
    const order = (g: Pick<GameState, 'series' | 'try'>) => staffBookPlays(staff, g, base, engine, labels).map((p) => p.pickerId).join();
    expect(order(at(3, 1, 40))).not.toBe(order(at(3, 15, 40)));
  });

  it('says where a play came from: the staff\'s own (its lineage), a copy, your design', () => {
    const { lg, staff, engine, labels } = setup();
    const base = lg.view().base, W = DEFAULT_STAFF_BOOK.words;
    const list = staffBookPlays(staff, at(1, 10, 75), base, engine, labels);
    for (const p of list.filter((x) => x.entry.origin === 'invented')) {
      expect(p.label).toBe(p.entry.program.name);
      // His parent's name: a standard play's label, or the name of the invention he came from when that is still in the book.
      const parent = staff.book.find((e) => e.program.id === p.entry.parent)?.program;
      expect(p.note).toBe(W.from(parent && !parent.id.startsWith('base.') ? parent.name || parent.id : labels(p.entry.parent!.slice(5))!));
    }
    for (const p of list.filter((x) => x.entry.origin === 'base')) expect(p.note).toBe('');
    // A copy and a design (made up on this staff's book).
    const inv = staff.book.find((e) => e.origin === 'invented')!;
    const mine: TeamStaff = {
      ...staff,
      book: [
        ...staff.book,
        { ...inv, program: { ...inv.program, id: 'other.2028.9', name: 'Iron Seam' }, origin: 'copied', from: 'harbor_otters' },
        { ...inv, program: { ...inv.program, id: 'design.1', name: 'My Wheel' }, origin: 'user' },
        { ...inv, program: { ...inv.program, id: 'kansas_city_ironworkers.2029.0', name: 'Gold Fork' }, parent: inv.program.id },
      ],
    };
    const more = staffBookPlays(mine, at(1, 10, 75), base, engine, labels);
    const by = (id: string) => more.find((p) => p.pickerId === id)!;
    expect(by('other.2028.9').note).toBe(W.copied('Harbor Otters'));
    expect([by('design.1').label, by('design.1').note]).toEqual([`${DEFAULT_STAFF_BOOK.designMark} My Wheel`, W.design]);
    expect(by('kansas_city_ironworkers.2029.0').note).toBe(W.from(inv.program.name));
    expect(teamWords('harbor_otters')).toBe('Harbor Otters');
  });

  it('a play your staff invented, called from the picker, is your row and replays bit for bit', () => {
    const { lg, staff, engine, labels } = setup();
    const inventedIds = new Set(staff.book.filter((e) => e.origin === 'invented').map((e) => e.program.id));
    let played = 0;
    for (let i = 0; i < 3000 && !lg.done && played < 3; i++) {
      const pre = lg.upcoming();
      if (!pre || pre.kind !== 'snap' || pre.snap.offense !== 0) { lg.step(); continue; }
      const g = at(pre.series.drive.down, pre.series.drive.distance, pre.series.drive.yardsToGoal);
      const pick = staffBookPlays(staff, g, lg.view().base, engine, labels).find((p) => inventedIds.has(p.pickerId) && p.kind === 'pass');
      if (!pick) { lg.step(); continue; }
      const l = lg.lineUp({ play: pick.pickerId });
      if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
      expect(l.ov.play).toBe(pick.entry.program.id);
      const local = playLocally(l);
      const scored = lg.yourTouchdown(l, local.state, local.events);
      const r = lg.playYours(l, local.taken.all, local.state, scored ? lg.tryOf(0) : undefined);
      if (isRefused(r)) throw new Error(r.refused);
      expect(r.matched).toBe(true);
      const wh = lg.view().log!, row = wh.plays[r.row!]!;
      const prog = wh.programs[row[COL.program]!]!;
      expect(prog.kind === 'program' ? prog.program.id : prog.id).toBe(pick.entry.program.id);
      const re = replayPlay(wh, r.row!);
      expect(re.state.tick).toBe(row[COL.ticks]);
      expect(stateCheck(re.state)).toBe(row[COL.check]);
      played++;
    }
    expect(played).toBe(3);
  });

  it('a league without staffs (and so quick play) has no book: the picker keeps the engine\'s list', () => {
    const lg = new LeagueGame(startJob(game('standard 1').ctx, game('standard 1').job));
    expect(lg.yourStaff()).toBeNull();
  });

  it('a standard play the engine lacks is called by its program', () => {
    const { staff, engine } = setup();
    const e = staff.book.find((x) => x.origin === 'base')!;
    const without = new Set([...engine].filter((id) => `base.${id}` !== e.program.id));
    expect(bookPickerId(e.program, engine)).toBe(e.program.id.slice(5));
    expect(bookPickerId(e.program, without)).toBe(e.program.id);
    expect(bookPrograms(staff, DEFAULT_GAME_CONFIG, without).some((d) => d.program.id === e.program.id)).toBe(true);
  });

  it('a play your staff dropped from its book isn\'t offered, and the run refuses it', () => {
    const { lg, staff, engine, labels } = setup();
    // The staff drops a standard play (its offseason drops its worst; here one is taken out, so the test always has one).
    const gone = staff.book.find((e) => e.origin === 'base' && e.program.kind === 'pass')!;
    const id = gone.program.id.slice(5);
    staff.book = staff.book.filter((e) => e !== gone);
    const dropped = [...engine].filter((x) => !staff.book.some((e) => e.program.id === `base.${x}`));
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped).toContain(id);
    const list = staffBookPlays(staff, at(1, 10, 75), lg.view().base, engine, labels);
    for (const x of dropped) {
      expect(list.some((p) => p.pickerId === x), x).toBe(false);
      expect(isRefused(lg.bookId(x)), x).toBe(true);
    }
  });

  it('a play the league\'s rules make illegal is benched: not offered (the sim never calls it)', () => {
    const { lg, staff, engine, labels } = setup();
    const base = lg.view().base;
    const inv = staff.book.find((e) => e.origin === 'invented' && e.program.kind === 'pass')!;
    // Every receiver 5 yd off the line: fewer than seven on the line, illegal under the standard rules.
    const bad = { ...inv, program: { ...inv.program, id: 'kansas_city_ironworkers.2029.7', name: 'Off Line', formation: { ...inv.program.formation, spots: [0, 1, 2, 3, 4].map((i) => ({ x: -14 + i * 7, y: 5 })) } } };
    expect(programLegal(bad.program, base)).toBe(false);
    const mine: TeamStaff = { ...staff, book: [...staff.book, bad] };
    const list = staffBookPlays(mine, at(1, 10, 75), base, engine, labels);
    expect(list.some((p) => p.pickerId === bad.program.id)).toBe(false);
    expect(list.length).toBe(staff.book.length);
    expect(bookPrograms(mine, base, engine).some((d) => d.program.id === bad.program.id)).toBe(false);
    // As the sim's caller has it: weight 0 for the benched play.
    expect(playWeights(mine, { down: 1, distance: 10, yardsToGoal: 75 }, base)[mine.book.length - 1]).toBe(0);
    // A book with no legal play left calls them all (a team always has an offense), so the picker offers them all.
    const allBad: TeamStaff = { ...staff, book: [bad] };
    expect(callableEntries(allBad, base)).toEqual([true]);
    expect(staffBookPlays(allBad, at(1, 10, 75), base, engine, labels).map((p) => p.pickerId)).toEqual([bad.program.id]);
  });
});
