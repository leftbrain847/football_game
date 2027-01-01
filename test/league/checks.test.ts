/**
 * The check at the line and the end of a half in a league game (docs/decisions/league_checks.md). Both are on by
 * default since 2026-12-27 (`DEFAULT_LINE_CHECK_CONFIG.enabled`, `DEFAULT_LATE_CONFIG.enabled`); off is the league
 * before. Every game here states both switches (`checksGame`). `LONG=1` prints the measured numbers.
 */
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, startClock, startSeries, type GameClock, type GameConfig, type SeriesState } from '../../engine/src';
import { COL, coachingOf, isKickRow, kickCheck, recomputeKick, replayPlay, startGame, startJob, stateCheck, staffsOf, type GameContext, type GameJob, type GameRun, type GameSimConfig, type Warehouse } from '../../src/league';
import type { GameStaff } from '../../src/league/match';
import type { DefenseDesign } from '../../src/league/adapt/defense_design';
import { kickersOf } from '../../src/franchise';
import { filmMemo, playEdges } from '../../src/league/adapt/ingame';
import { CHECK_DECISION, DEFAULT_LINE_CHECK_CONFIG, callsBehind, checkTo, lookValues, shownLook } from '../../src/league/adapt/line';
import { clockForces, DEFAULT_LATE_CONFIG, lateFactors, lateKick, lateMode, lateNoPunt, latePlaysFirst, lateSnapSeconds, lateView, lateWeights } from '../../src/league/adapt/late';
import { decisionKey, pickIndex } from '../../src/league/adapt/choose';
import { FOURTH_DECISION } from '../../src/league/adapt/decisions';
import { DEFAULT_INGAME_CONFIG } from '../../src/league/adapt/ingame';
import { callOfKey, PLAY_KINDS } from '../../src/league/playlog';
import { callProgram, playWeights, type TeamStaff } from '../../src/league/adapt/staff';
import { freshWorld, leagueJobs, played, seasonedWorld } from './ingame_measure';
import { checksGame, checksReport, pairedChecks } from './checks_measure';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 600_000 });

const base = DEFAULT_GAME_CONFIG, cfg = resolveConfig(base), AO = cfg.next.ao;
const BOX = AO.check;
const man = (x: number, y: number, side = 'defense') => ({ side, pos: { x, y } });

describe('the look: where the defense stands, counted', () => {
  it('is the men in the box and the men deep, and nothing about the call', () => {
    const state = { spotX: 26, losY: 50, disks: [man(26, 51), man(30, 53), man(34, 57), man(35, 52), man(26, 60), man(10, 59), man(26, 20, 'offense')] };
    expect(shownLook(state as never, BOX)).toBe('3-2');
    expect(shownLook({ ...state, disks: [] } as never, BOX)).toBe('0-0');
  });

  it('the calls behind a look are the ones that line up that way, at the odds they are made; a look no call shows is not read', () => {
    const prior = { 'runBlitz+0': 10, 'runBlitz+1': 10, 'cover3+0': 60, 'cover1+0': 20, 'zone+0': 0 };
    const lookOf = (c: string): string => (c.startsWith('runBlitz') ? '8-1' : '7-2');
    expect(callsBehind('8-1', prior, lookOf)).toEqual({ 'runBlitz+0': 0.5, 'runBlitz+1': 0.5 });
    expect(callsBehind('7-2', prior, lookOf)).toEqual({ 'cover3+0': 0.75, 'cover1+0': 0.25 });
    expect(callsBehind('9-0', prior, lookOf)).toBeNull();
    expect(callsBehind('8-1', {}, lookOf)).toBeNull();
  });
});

describe('the check: the chooser\'s own weights with the look in them, the first call\'s draw carried over', () => {
  const book = [{ program: { kind: 'run' as const } }, { program: { kind: 'run' as const } }, { program: { kind: 'pass' as const } }, { program: { kind: 'pass' as const } }];
  const w0 = [0.2, 0.3, 0.3, 0.2], any = (): boolean => true, draws = Array.from({ length: 200 }, (_, i) => (i + 0.5) / 200);
  const better = [0, 0, 1, 1];

  it('a look that moved no weight leaves every call standing, whatever the draw', () => {
    for (const u of draws) expect(checkTo(book, pickIndex(w0, u), w0, w0, u, better, any)).toBeNull();
  });

  it('when the look moves weight off the first plays in the book onto the rest (runs halved, passes up), a call is left as often as weight left it', () => {
    // The look halves the runs and gives it to the passes.
    const w1 = [0.1, 0.15, 0.45, 0.3];
    let left = 0, runs = 0;
    for (const u of draws) {
      const i0 = pickIndex(w0, u), to = checkTo(book, i0, w0, w1, u, better, any);
      if (book[i0]!.program.kind === 'run') { runs++; if (to !== null) { left++; expect(book[to]!.program.kind).toBe('pass'); } }
      else expect(to).toBeNull();
    }
    expect(left / runs).toBeCloseTo(0.5, 1);
  });

  it('never to a play its film rates no better against the look, nor out of or into a kind it may not, nor to a play it cannot get to', () => {
    const w1 = [0.1, 0.15, 0.45, 0.3];
    for (const u of draws) {
      const i0 = pickIndex(w0, u);
      expect(checkTo(book, i0, w0, w1, u, [0, 0, 0, 0], any)).toBeNull();
      expect(checkTo(book, i0, w0, w1, u, better, any, { from: ['pass'], to: ['run', 'pass'], minGainEpa: 0 })).toBeNull();
      expect(checkTo(book, i0, w0, w1, u, better, any, { from: ['run', 'pass'], to: ['run'], minGainEpa: 0 })).toBeNull();
      expect(checkTo(book, i0, w0, w1, u, better, any, { from: ['run', 'pass'], to: ['run', 'pass'], minGainEpa: 1 })).toBeNull();
      expect(checkTo(book, i0, w0, w1, u, better, (i) => i < 2)).toBeNull();
      const to = checkTo(book, i0, w0, w1, u, better, (i) => i !== 2);
      if (to !== null) expect(to).toBe(3);
    }
  });
});

/** A staff of the fresh league with the film given. */
const withFilm = (staff: TeamStaff, defense: TeamStaff['defense']): TeamStaff => ({ ...staff, defense });
/** Film that says one thing about the run blitz: `runs` EPA a snap for every run against it and `passes` for every pass; every other call, nothing either way. */
const blitzFilm = (staff: TeamStaff, runs: number, passes: number): TeamStaff['defense'] => {
  const out: TeamStaff['defense'] = {};
  for (const e of staff.book) {
    out[`runBlitz+0|${e.program.id}`] = [300, 300 * (e.program.kind === 'run' ? runs : passes)];
    for (const c of ['cover3+0', 'cover1+0', 'zone+0']) out[`${c}|${e.program.id}`] = [300, 0];
  }
  return out;
};

describe('a staff whose film says the run blitz stops its runs and gives up its passes', () => {
  const staff0 = Object.values(coachingOf(freshWorld())!.staffs)[0]!;
  const sit = { down: 1, distance: 10, yardsToGoal: 60 };

  it('values each play against the calls behind the look from its own film, shrunk as the chooser shrinks it', () => {
    const staff = withFilm(staff0, blitzFilm(staff0, -0.5, 0.5)), memo = filmMemo(staff), q = { 'runBlitz+0': 1 };
    const v = lookValues(staff, q, memo), edges = playEdges(staff, q, memo);
    staff.book.forEach((e, i) => {
      // 300 snaps at ±0.5 against the run blitz, 900 at 0 against the rest: the play's mean over 1,200 snaps (shrunk toward
      // every snap's by the chooser's 60) and the cell shrunk toward it by 20 snaps.
      const sign = e.program.kind === 'run' ? -1 : 1, mean = (sign * 150 + 60 * memo.pooled) / (1200 + 60), cell = (sign * 150 + 20 * mean) / 320;
      expect(v[i]).toBeCloseTo(cell, 10);
      expect(Math.sign(edges[i]!)).toBe(sign);
    });
  });

  it('checks out of a run into a pass when it sees the loaded box, never the other way, and with the film the other way round it stays in its runs', () => {
    const count = (runs: number, passes: number): { out: number; runs: number; back: number } => {
      const staff = withFilm(staff0, blitzFilm(staff0, runs, passes)), memo = filmMemo(staff), q = { 'runBlitz+0': 1 };
      const w0 = playWeights(staff, sit, base), w1 = playWeights(staff, sit, base, undefined, undefined, playEdges(staff, q, memo)), v = lookValues(staff, q, memo);
      const r = { out: 0, runs: 0, back: 0 };
      for (let i = 0; i < 400; i++) {
        const u = (i + 0.5) / 400, i0 = pickIndex(w0, u), to = checkTo(staff.book, i0, w0, w1, u, v, () => true);
        const from = staff.book[i0]!.program.kind;
        if (from === 'run') r.runs++;
        if (to === null) continue;
        expect(v[to]!).toBeGreaterThan(v[i0]!);
        if (from === 'run' && staff.book[to]!.program.kind === 'pass') r.out++;
        if (from === 'pass' && staff.book[to]!.program.kind === 'run') r.back++;
      }
      return r;
    };
    const says = count(-0.5, 0.5), not = count(0.5, -0.5);
    expect(says.runs).toBeGreaterThan(20);
    expect(says.out / says.runs).toBeGreaterThan(0.5);
    expect(says.back).toBe(0);
    expect(not.out).toBe(0);
    expect(not.back).toBeGreaterThan(0);
  });
});

/** Every row of a finished game's log replays to the check it was logged with. */
function replays(wh: Warehouse): void {
  for (let i = 0; i < wh.plays.length; i++) {
    const k = isKickRow(wh.plays[i]!) ? recomputeKick(wh, i) : null;
    expect(k ? kickCheck(k.kick, k.after) : stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
  }
}
const kindIn = (staff: TeamStaff, id: string): string | undefined => staff.book.find((e) => e.program.id === id)?.program.kind;
const scrimmageRow = (wh: Warehouse, n: number): number[] => wh.plays.find((r) => r[COL.n] === n && PLAY_KINDS[r[COL.kind]!] === 'scrimmage')!;
const playedId = (wh: Warehouse, row: number[]): string => { const p = wh.programs[row[COL.program]!]!; return p.kind === 'program' ? p.program.id : p.id; };

describe('a league game with the checks on', () => {
  const f = smallFranchise(11), t = f.league.teams.map((x) => x.id), w = seasonedWorld(), c = coachingOf(w)!;
  const pair = staffsOf(c, t[2]!, t[3]!)!;
  const adaptiveWith = (config: GameSimConfig, staffs: readonly [GameStaff, GameStaff] = pair, seed = 77): GameRun => startGame(w.franchise, t[2]!, t[3]!, seed, { config, log: true, staffs, ep: c.ep });
  const adaptive = (check: boolean, late = false): GameRun => adaptiveWith(checksGame(check, late, 240));
  /** The home staff believes `blitzFilm`; the away defense's scheme is the run blitz and little else. */
  const loaded = (runs: number, passes: number): readonly [GameStaff, GameStaff] => [
    { ...pair[0], staff: withFilm(pair[0].staff, blitzFilm(pair[0].staff, runs, passes)) },
    { ...pair[1], staff: { ...pair[1].staff, style: { ...pair[1].staff.style, schemeMix: { runBlitz: 100_000 } } } },
  ];

  /**
   * A game played to the end once, for the tests that only read it (the run, its result, and that result written out
   * as it was then). A game compared with it for being the same is always its own run.
   */
  const once = (make: () => GameRun) => {
    let g: (ReturnType<typeof played> & { run: GameRun; json: string }) | undefined;
    return () => (g ??= (() => { const run = make(), p = played(run); return { ...p, run, json: JSON.stringify(p.result) }; })());
  };
  const bothOn = once(() => adaptive(true, true)), checkOn = once(() => adaptive(true)), checkOff = once(() => adaptive(false));

  it('both switches are on by default (a config that does not say is the shipped one); off is the league before', () => {
    expect(DEFAULT_LINE_CHECK_CONFIG.enabled).toBe(true);
    expect(DEFAULT_LATE_CONFIG.enabled).toBe(true);
    const plain = startGame(w.franchise, t[2]!, t[3]!, 77, { config: { ...checksGame(false, false, 240), lineCheck: undefined as never, late: undefined as never }, log: true, staffs: pair, ep: c.ep });
    const { run: off, result: r } = checkOff();
    expect(JSON.stringify(played(plain).result)).toBe(bothOn().json);
    expect(JSON.stringify(r)).not.toBe(JSON.stringify(played(plain).result));
    expect(off.view().checks).toBeNull();
    expect(off.view().film).toEqual([[], []]);
    expect(r.log!.games[0]!.lineCheck).toBeUndefined();
    expect(r.log!.games[0]!.late).toBeUndefined();
    expect(r.log!.games[0]!.checks).toBeUndefined();
  });

  it('on, the game changes, replays bit for bit, and every row of its log replays', () => {
    const a = checkOn(), b = played(adaptive(true)).result;
    expect(a.json).toBe(JSON.stringify(b));
    expect(a.json).not.toBe(checkOff().json);
    replays(a.result.log!);
  });

  it('stepped with a look ahead before every step, and played live with the sim\'s inputs, it is the straight game', () => {
    const straight = bothOn().json;
    const peeked = adaptive(true, true);
    for (;;) { const p = peeked.peek(); const s = peeked.step(); if (p && p.kind === 'snap') expect(s.n).toBe(p.n); if (s.done) break; }
    expect(JSON.stringify(peeked.finish())).toBe(straight);
    const live = adaptive(true, true);
    for (;;) {
      const g = live.live();
      let r = g.next();
      while (!r.done) r = g.next(r.value.inputs);
      if (r.value.done) break;
    }
    expect(JSON.stringify(live.finish())).toBe(straight);
  });

  it('the check follows the in-game read\'s switch: with the reads off it uses the season film alone and no film of the game is kept; on, this game\'s calls are counted in', () => {
    const { run: off, result: a } = checkOn();
    expect(off.view().reads).toBeNull();
    expect(off.view().film).toEqual([[], []]);
    expect(off.view().checks![0][0] + off.view().checks![1][0]).toBeGreaterThan(0);
    // The same staffs with the reads on keep the game's film and blend it into what they expect behind a look.
    const on = adaptiveWith({ ...checksGame(true, false, 240), ingame: { ...DEFAULT_INGAME_CONFIG, enabled: true } }), b = played(on).result;
    expect(on.view().film[0].length + on.view().film[1].length).toBeGreaterThan(0);
    expect(JSON.stringify(b)).not.toBe(JSON.stringify(a));
    // And the reads on with the checks off keep the same film as before: the check adds none of its own.
    const reads = adaptiveWith({ ...checksGame(false, false, 240), ingame: { ...DEFAULT_INGAME_CONFIG, enabled: true } });
    played(reads);
    expect(reads.view().film[0].length + reads.view().film[1].length).toBeGreaterThan(0);
  });

  it('each check is on the game\'s row (the snap, the play first called, the look shown), counted in the view and on the tape', () => {
    // A game with a few checks in it (about one a game, and the shared game of seed 77 has none).
    const run = adaptiveWith(checksGame(true, false, 240), pair, 83), r = played(run).result, wh = r.log!, checks = wh.games[0]!.checks!;
    expect(checks.length).toBeGreaterThan(0);
    const counts = run.view().checks!;
    expect(counts[0][1] + counts[1][1]).toBe(checks.length);
    expect(counts[0][0] + counts[1][0]).toBeGreaterThan(checks.length);
    for (const [n, from, look] of checks) {
      const row = scrimmageRow(wh, n);
      expect(playedId(wh, row)).not.toBe(from);
      expect(look).toMatch(/^\d+-\d+$/);
      // From where it stood: the play it checked to lines up as the one it called.
      const book = pair[row[COL.offense]!]!.staff.book, form = (id: string): string => JSON.stringify(book.find((e) => e.program.id === id)!.program.formation);
      expect(form(playedId(wh, row))).toBe(form(from));
    }
    const filmed = Object.entries(r.tape.decisions ?? {}).filter(([k]) => k.startsWith(`${CHECK_DECISION}@`));
    const sumOf = (opt: string): number => filmed.filter(([k]) => k.endsWith(`|${opt}`)).reduce((a, [, l]) => a + l[0], 0);
    expect(sumOf('check')).toBe(checks.length);
    expect(sumOf('check') + sumOf('stay')).toBe(counts[0][0] + counts[1][0]);
    expect(r.tape.decisions![decisionKey(CHECK_DECISION, checks[0]![2], 'check')]).toBeDefined();
  });

  it('the log\'s game row keeps the settings, and the game simulated again from the row is the same game', () => {
    const tuned = checksGame(true, true, 240, { chance: 0.5 });
    const first = played(adaptiveWith(tuned)).result, row = first.log!.games[0]!;
    expect(row.lineCheck).toEqual({ ...DEFAULT_LINE_CHECK_CONFIG, enabled: true, chance: 0.5 });
    expect(row.late).toEqual({ ...DEFAULT_LATE_CONFIG, enabled: true });
    expect(JSON.stringify(first)).not.toBe(bothOn().json);
    const again = startGame(w.franchise, row.home, row.away, row.seed, { config: { ...checksGame(false, false), engine: deepMerge(row.engine[0] as GameConfig, row.engine[1] as GameConfig), lineCheck: row.lineCheck!, late: row.late! }, log: true, staffs: staffsOf(c, row.home, row.away)!, ep: c.ep });
    expect(JSON.stringify(played(again).result)).toBe(JSON.stringify(first));
  });

  it('a loaded box makes a staff check out of its runs into passes when its film says so, and not when its film says the runs win', () => {
    const tally = (runs: number, passes: number): { out: number; back: number; loaded: number } => {
      const out = { out: 0, back: 0, loaded: 0 };
      for (const seed of [78, 79]) {
        const r = played(adaptiveWith(checksGame(true, false, 240), loaded(runs, passes), seed)).result, wh = r.log!;
        for (const [n, from, look] of wh.games[0]!.checks ?? []) {
          const row = scrimmageRow(wh, n);
          if (row[COL.offense] !== 0) continue;
          const a = kindIn(pair[0].staff, from), b = kindIn(pair[0].staff, playedId(wh, row));
          if (Number(look.split('-')[0]) >= BOX.boxMen) out.loaded++;
          if (a === 'run' && b === 'pass') out.out++;
          if (a === 'pass' && b === 'run') out.back++;
        }
      }
      return out;
    };
    const says = tally(-0.5, 0.5), not = tally(0.5, -0.5);
    expect(says.loaded).toBeGreaterThan(3);
    expect(says.out).toBeGreaterThan(3);
    expect(says.back).toBe(0);
    expect(not.out).toBe(0);
    expect(not.back).toBeGreaterThan(3);
  });

  it('it reads the look shown, never the call: a defense that walks a safety into the box on every snap, whatever it plays, is checked against as a run blitz', () => {
    // The away defense's own design: its last safety lined up in the box (a layer on every snap it defends, whatever the call).
    const show: DefenseDesign = { v: 1, id: 'def.900', name: 'Loaded for show', rev: 0, men: Array.from({ length: 11 }, (_, i) => ({ at: i === 10 ? { x: 6.5, y: 6 } : null, duty: null })) };
    const fooled = [{ ...pair[0], staff: withFilm(pair[0].staff, blitzFilm(pair[0].staff, -0.5, 0.5)) }, { ...pair[1], defenseDesign: show }] as const;
    let shows = 0, other = 0;
    for (const seed of [78, 79, 80]) {
      const wh = played(adaptiveWith(checksGame(true, false, 240), fooled, seed)).result.log!;
      for (const [n, from, look] of wh.games[0]!.checks ?? []) {
        const row = scrimmageRow(wh, n);
        if (row[COL.offense] !== 0 || kindIn(pair[0].staff, from) !== 'run') continue;
        // Every check out of a run was at a loaded box and into a pass...
        expect(Number(look.split('-')[0])).toBeGreaterThanOrEqual(BOX.boxMen);
        expect(kindIn(pair[0].staff, playedId(wh, row))).toBe('pass');
        shows++;
        // ...and the call behind the box was mostly not the run blitz at all.
        if (callOfKey(wh.calls[row[COL.call]!]!).coverage !== 'runBlitz') other++;
      }
    }
    expect(other).toBeGreaterThan(3);
    expect(other / shows).toBeGreaterThan(0.5);
  });

  it('the engine\'s own disguise (`defense.disguise`) moves no man before a simmed snap, so the look is the one on the field: the game with it on replays and is its straight self when peeked', () => {
    const game = checksGame(true, false, 240, {}, { defense: { disguise: { rate: 1 } } });
    const straight = played(adaptiveWith(game)).result;
    replays(straight.log!);
    const peeked = adaptiveWith(game);
    for (;;) { peeked.peek(); if (peeked.step().done) break; }
    expect(JSON.stringify(peeked.finish())).toBe(JSON.stringify(straight));
  });

  it('a league with no staffs has no film to value a look with: the check on is off, bit for bit; and a new league\'s staffs, with no film, check nothing', () => {
    const standard = (check: boolean): GameRun => startGame(f, t[0]!, t[1]!, 77, { config: checksGame(check, false, 240), log: true });
    const on = standard(true);
    expect(JSON.stringify(played(on).result)).toBe(JSON.stringify(played(standard(false)).result));
    expect(on.view().checks).toBeNull();
    const fw = freshWorld(), fc = coachingOf(fw)!, ft = fw.franchise.league.teams.map((x) => x.id);
    const fresh = (check: boolean): GameRun => startGame(fw.franchise, ft[0]!, ft[1]!, 79, { config: checksGame(check, false, 240), staffs: staffsOf(fc, ft[0]!, ft[1]!)!, ep: fc.ep });
    const fr = fresh(true), a = played(fr).result;
    expect(fr.view().checks).toEqual([[0, 0], [0, 0]]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(played(fresh(false)).result));
  });

  it('a team an override speaks for keeps its own call: no check and no clock play (its kicks: the end of a half, below)', () => {
    const run = adaptive(true, true), v0 = run.view();
    let checkedSteps = 0;
    for (;;) {
      const p = run.peek();
      if (!p) break;
      const off0 = run.view().series.drive.offense, mine = run.peek({ team: off0 })!;
      if (mine.kind === 'snap' && mine.snap.offense === off0) {
        // Its staff's own draw from its own film, as the league before made it.
        expect(mine.snap.playId).toBe(callProgram(pair[off0].staff, mine.series.drive, v0.base, mine.snap.setup.seed * 13).entry.program.id);
        if (p.kind === 'snap' && p.snap.playId !== mine.snap.playId) checkedSteps++;
        // A person's snap across from it (his defensive call) is the screen's to check: the league does not. A kneel or a spike is the clock's, not a check.
        const def = off0 === 0 ? 1 : 0, his = run.peek({ team: def, defense: mine.snap.defense })!;
        if (his.kind === 'snap' && !his.snap.config.clockPlays.call && lateMode(lateView(his.series, his.clock, v0.config), AO) === null) expect(his.snap.playId).toBe(mine.snap.playId);
      }
      if (run.step().done) break;
    }
    expect(checkedSteps).toBeGreaterThan(0);
  });
});

describe('the end of a half: the engine\'s own clock rules, for a league offense', () => {
  const series0 = startSeries(cfg);
  const at = (quarter: number, secondsLeft: number, lead: number, down = 1, yardsToGoal = 50, distance = 10): { series: SeriesState; clock: GameClock } => ({
    series: { ...series0, score: lead >= 0 ? [lead, 0] : [0, -lead], drive: { ...series0.drive, offense: 0, down, distance, yardsToGoal } },
    clock: { ...startClock(series0, cfg), quarter, secondsLeft, running: true, playClock: 40 },
  });
  const view = (...a: Parameters<typeof at>) => { const g = at(...a); return lateView(g.series, g.clock, cfg); };

  it('the mode is the engine\'s: the drill behind or level late and before halftime in reach, the last play, the lead to protect, else none', () => {
    expect(lateMode(view(4, 100, -4), AO)).toBe('twoMinute');
    expect(lateMode(view(4, 100, 0), AO)).toBe('twoMinute');
    expect(lateMode(view(4, 200, 4), AO)).toBe('milk');
    expect(lateMode(view(4, 300, 4), AO)).toBeNull();
    expect(lateMode(view(2, 100, 7, 1, 50), AO)).toBe('twoMinute');
    expect(lateMode(view(2, 100, 0, 1, 90), AO)).toBeNull();
    expect(lateMode(view(2, 5, 0, 1, 45), AO)).toBe('lastPlay');
    expect(lateMode(view(1, 500, 0, 2, 40, 1), AO)).toBeNull();
  });

  it('seconds left in a half and in range: the field goal, on any down; late only when three points help', () => {
    const kicker = {};
    expect(lateKick(view(2, 8, 7, 1, 15), cfg, kicker, AO)).toBe(true);
    expect(lateKick(view(2, 30, 7, 1, 15), cfg, kicker, AO)).toBe(false);
    expect(lateKick(view(2, 8, 0, 1, 70), cfg, kicker, AO)).toBe(false);
    expect(lateKick(view(4, 8, -2, 2, 15), cfg, kicker, AO)).toBe(true);
    expect(lateKick(view(4, 8, -7, 2, 15), cfg, kicker, AO)).toBe(false);
    expect(lateKick(view(4, 8, 3, 2, 15), cfg, kicker, AO)).toBe(false);
  });

  it('one more play before the kick: with a timeout, a down to spare and the seconds for a play and the kick; else the kick now', () => {
    const need = AO.twoMinute.playSeconds + DEFAULT_LATE_CONFIG.playFirst.kickSeconds, L = DEFAULT_LATE_CONFIG;
    expect(need).toBeLessThanOrEqual(AO.endOfHalf.kickWithinSeconds);
    const g = at(2, need, 0, 1, 20), v = lateView(g.series, g.clock, cfg);
    expect(v.clock!.timeouts).toBeGreaterThan(0);
    expect(latePlaysFirst(v, false, L, AO)).toBe(true);
    expect(latePlaysFirst(v, true, L, AO)).toBe(false);
    const short = at(2, need - 1, 0, 1, 20);
    expect(latePlaysFirst(lateView(short.series, short.clock, cfg), false, L, AO)).toBe(false);
    const none = lateView(g.series, { ...g.clock, timeouts: [0, 3] }, cfg);
    expect(latePlaysFirst(none, false, L, AO)).toBe(false);
    expect(latePlaysFirst(v, false, { playFirst: { kickSeconds: 100 } }, AO)).toBe(false);
  });

  it('the clock forces a last play and a lead\'s run (kept off the play film); a drill\'s play is the caller\'s own', () => {
    expect([clockForces('lastPlay'), clockForces('milk'), clockForces('twoMinute'), clockForces(null)]).toEqual([true, true, false, false]);
  });

  it('behind with the game about to end: no punt', () => {
    expect(lateNoPunt(view(4, 50, -3, 4), AO)).toBe(true);
    expect(lateNoPunt(view(4, 50, 3, 4), AO)).toBe(false);
    expect(lateNoPunt(view(4, 200, -3, 4), AO)).toBe(false);
    expect(lateNoPunt(view(2, 50, -3, 4), AO)).toBe(false);
  });

  it('the clock multiplies the caller\'s own weights: fewer runs in the drill, more with a lead, deep only on the last play', () => {
    const plays = [{ kind: 'run' as const }, { kind: 'pass' as const, depth: 'short' as const }, { kind: 'pass' as const, depth: 'deep' as const }], w = [0.4, 0.4, 0.2];
    const share = (x: readonly number[], i: number): number => x[i]! / x.reduce((a, b) => a + b, 0);
    const drill = view(4, 100, -4), milk = view(4, 200, 4), last = view(2, 5, 0, 1, 45);
    expect(share(lateWeights(w, lateFactors(plays, drill, 'twoMinute', AO)), 0)).toBeLessThan(0.4);
    expect(share(lateWeights(w, lateFactors(plays, milk, 'milk', AO)), 0)).toBeGreaterThan(0.4);
    expect(lateWeights(w, lateFactors(plays, last, 'lastPlay', AO))).toEqual([0, 0, 0.2]);
    // Nothing deep in the book: its own weights stand.
    expect(lateWeights([0.5, 0.5], lateFactors(plays.slice(0, 2), last, 'lastPlay', AO))).toEqual([0.5, 0.5]);
  });

  it('the tempo: the hurry-up in a drill, the slow snap with a lead, the usual tempo backed up before halftime', () => {
    const g = at(2, 100, 0, 1, 90), A = cfg.clock.ai;
    expect(lateSnapSeconds(g.series, g.clock, 'twoMinute', false, cfg)).toBe(A.hurrySeconds);
    expect(lateSnapSeconds(g.series, g.clock, 'milk', true, cfg)).toBe(A.milkSeconds);
    expect(lateSnapSeconds(g.series, g.clock, null, false, cfg)).toBe(A.normalSeconds);
    expect(lateSnapSeconds(g.series, { ...g.clock, playClock: 5 }, 'milk', true, cfg)).toBe(4);
  });

  describe('in league games', () => {
    // Three rounds of the week (12 adaptive games; two until the one expected-points table went on, 2026-12-27,
    // docs/decisions/switch_on_3.md): a field goal before fourth down is rare (#538 counted 1 in 16 adaptive games), and
    // on the league's table the first eight games have none; the test below asks for at least one.
    // Three rounds of standard games (was one): with contact physics on, no half in the first round ends with a kick to decide.
    const { ctx, jobs } = leagueJobs(true, 3), std = leagueJobs(false, 3);
    /**
     * The week's games with the check off and the end of a half as given (`checksGame(false, late, 300)`), each kept as
     * `scan` played it: the run share's report and the replay test's "switch off" game read the same games. A scanned
     * game is only looked ahead at, never overridden, so it is the straight game.
     */
    type Simmed = { run: GameRun; result: ReturnType<typeof played>['result'] };
    const kept = new Map<GameJob, Simmed[]>();
    const keep = (job: GameJob, late: boolean, g: Simmed): Simmed => { const at = kept.get(job) ?? []; at[+late] = g; kept.set(job, at); return g; };
    const simmed = (world: typeof ctx, job: GameJob, late: boolean): Simmed => {
      const g = kept.get(job)?.[+late];
      if (g) return g;
      const run = startGameOf(world, job, checksGame(false, late, 300));
      return keep(job, late, { run, result: played(run).result });
    };
    type Scan = { early: number; missed: number; punts: number; first: number; firstKicked: number; stopped: number; leadPunts: number; forced: number; drill: number };
    const scan = (late: boolean, world: typeof ctx, job: (typeof jobs)[number], other?: GameSimConfig): Scan => {
      const game = other ?? checksGame(false, late, 300);
      const run = startGameOf(world, job, game), v0 = run.view(), AO = v0.config.next.ao, L = game.late!, out: Scan = { early: 0, missed: 0, punts: 0, first: 0, firstKicked: 0, stopped: 0, leadPunts: 0, forced: 0, drill: 0 };
      const downs = v0.config.sport.series.downsPerSeries, half = Math.ceil(v0.config.clock.quarters / 2);
      // The team that ran a play first, with a timeout to stop the clock for the kick.
      let owed: number | null = null;
      let fourthFilm = 0;
      for (;;) {
        const p = run.peek();
        if (!p) break;
        if (p.kind !== 'over') {
          const off = p.series.drive.offense, lv = lateView(p.series, p.clock, v0.config), kicker = kickersOf(run.view().lineups[off]).kicker;
          // A snap where the clock says kick, and a punt where it says never.
          const first = lateKick(lv, v0.config, kicker, AO) && latePlaysFirst(lv, p.series.drive.down >= downs, L, AO);
          // A kneel or a spike (./clock_plays.test.ts) is the clock's own snap: no play was called, and a spike is for the kick on the next step.
          const called = p.kind === 'snap' && p.snap.playId !== 'kneel' && p.snap.playId !== 'spike';
          if (called && lateKick(lv, v0.config, kicker, AO) && !first) out.missed++;
          if (late && first) {
            // A timeout and the seconds for a play and the kick: the play first, never the last play's deep shot alone, and the timeout is still its.
            expect(p.kind).toBe('snap');
            expect(lv.clock!.half).toBeGreaterThanOrEqual(AO.twoMinute.playSeconds + L.playFirst.kickSeconds);
            expect(p.clock.timeouts[off]).toBeGreaterThan(0);
            out.first++;
          }
          // A team about to punt is in no drill: before halftime it neither hurries nor spends a timeout unless the clock rule (behind, or level) would.
          const now = run.view(), own = run.peek({ team: off });
          // After the play its clock is stopped for the kick: if it still ran, in the same half and still in a drill, a timeout is called:
          // its own, unless the defense (which is asked first) stopped the clock itself, and then it keeps its own.
          if (owed === now.series.drive.offense && now.clock.running && now.clock.phase !== 'final' && lateMode(lateView(now.series, now.clock, v0.config), AO) !== null && own?.kind !== 'kick') { expect(p.timeouts.length).toBeGreaterThan(0); if (p.timeouts[0] !== owed) expect(p.timeouts).toEqual([owed === 0 ? 1 : 0]); out.stopped++; }
          if (owed === now.series.drive.offense && p.kind === 'kick' && p.call === 'fieldGoal') out.firstKicked++;
          owed = late && first ? off : null;
          if (late && p.kind === 'kick' && p.call === 'punt' && now.clock.quarter <= half && lateMode(lateView(now.series, now.clock, v0.config), AO) !== null) {
            out.leadPunts++;
            expect(JSON.stringify(p)).toBe(JSON.stringify(own));
            if (now.series.score[off] > now.series.score[off === 0 ? 1 : 0]) expect(p.timeouts).not.toContain(off);
          }
          if (late && called && clockForces(lateMode(lv, AO))) out.forced++;
          if (late && called && lateMode(lv, AO) === 'twoMinute') out.drill++;
          // Fourth down's film: its staff's own decision only (the clock's kick and the clock's go are not on it).
          if (late && p.series.drive.down >= downs && own && own.kind === p.kind && (p.kind !== 'kick' || (own.kind === 'kick' && own.call === p.call))) fourthFilm++;
          if (p.kind === 'kick' && p.call === 'punt' && lateNoPunt(lv, AO)) out.punts++;
          if (p.kind === 'kick' && p.call === 'fieldGoal' && p.series.drive.down < v0.config.sport.series.downsPerSeries) {
            out.early++;
            // A team an override speaks for kicks only on its own fourth down: the clock's field goal is not made for it.
            const his = run.peek({ team: p.team });
            expect(!his || his.kind !== 'kick' || his.series.drive.down >= v0.config.sport.series.downsPerSeries).toBe(true);
          }
        }
        if (run.step().done) break;
      }
      if (late) {
        const v = run.view(), result = run.finish(), tape = result.tape, sum = (o: Record<string, readonly number[]>): number => Object.values(o).reduce((a, l) => a + l[0]!, 0);
        // The clock's forced plays (a last play, a lead's run) are counted, and are not on the film staffs learn plays from; the calls they met are.
        const picks = v.clockPicks![0] + v.clockPicks![1];
        expect(picks).toBe(out.forced);
        expect(sum(tape.plays)).toBe(sum(tape.defense) - picks);
        expect(sum(tape.sits)).toBe(sum(tape.defSits) - picks);
        expect(sum(tape.matchups)).toBe(sum(tape.plays));
        if (world === ctx) expect(sum(Object.fromEntries(Object.entries(tape.decisions ?? {}).filter(([k]) => k.startsWith(`${FOURTH_DECISION}@`))))).toBeLessThanOrEqual(fourthFilm);
        if (!other) keep(job, late, { run, result });
      } else {
        expect(run.view().clockPicks).toBeNull();
        if (!other) keep(job, late, { run, result: run.finish() });
      }
      return out;
    };
    const total = (late: boolean, world: typeof ctx, js: typeof jobs): Scan => js.map((j) => scan(late, world, j)).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k as keyof Scan] + b[k as keyof Scan]])) as Scan);

    it('with seconds left in a half and a field goal in range the team kicks, on any down, and a team behind at the end never punts: adaptive and standard leagues alike', () => {
      const on = total(true, ctx, jobs), off = total(false, ctx, jobs);
      expect(on.missed).toBe(0);
      expect(on.punts).toBe(0);
      expect(on.early).toBeGreaterThan(0);
      expect(off.early).toBe(0);
      // The clock's plays are off the play film (checked game by game in `scan`); a drill's are its own and stay on it.
      expect(on.forced).toBeGreaterThan(0);
      expect(on.drill).toBeGreaterThan(0);
      expect(off.missed).toBeGreaterThan(0);
      const sOn = total(true, std.ctx, std.jobs), sOff = total(false, std.ctx, std.jobs);
      expect(sOn.missed).toBe(0);
      expect(sOn.punts).toBe(0);
      expect(sOff.early).toBe(0);
      expect(sOn.early + sOff.missed).toBeGreaterThan(0);
      // Punts before halftime with the clock in a mode: each is the team's own step (no drill's hurry or timeout before it; checked in `scan`).
      expect(on.leadPunts + sOn.leadPunts).toBeGreaterThan(0);
    });

    it('with a timeout and the seconds for a play and the kick, the offense plays first and stops the clock after it; with that turned off it kicks at once', () => {
      // The engine's window for the kick widened (40 seconds) so the case comes up at all (a drill spends its timeouts early, so it is rare: once in
      // these 12 games, and there the play left the clock stopped; the timeout after a play that leaves it running is asserted in `scan` when it happens).
      const wide = { next: { ao: { endOfHalf: { kickWithinSeconds: 40 } } } };
      const on = checksGame(false, true, 300, {}, wide), never: GameSimConfig = { ...on, late: { ...on.late!, playFirst: { kickSeconds: 1e9 } } };
      const sum = (x: Scan[], k: keyof Scan): number => x.reduce((t, y) => t + y[k], 0);
      // The same 24 games always; then more, until one has the case, kick and all (with the contact physics it comes twice in 56).
      const all = leagueJobs(true, 14).jobs, a = all.slice(0, leagueJobs(true, 6).jobs.length).map((j) => scan(true, ctx, j, on));
      for (const j of all.slice(a.length)) {
        if (sum(a, 'first') && sum(a, 'firstKicked')) break;
        a.push(scan(true, ctx, j, on));
      }
      const b = jobs.map((j) => scan(true, ctx, j, never));
      expect(sum(a, 'first')).toBeGreaterThan(0);
      expect(sum(a, 'firstKicked')).toBeGreaterThan(0);
      expect(sum(a, 'missed')).toBe(0);
      expect(sum(b, 'first')).toBe(0);
      expect(sum(b, 'missed')).toBe(0);
      expect(sum(b, 'early')).toBeGreaterThan(0);
    });

    it('a team ahead late runs the ball and one behind throws it: more than with the switch off', () => {
      const report = (late: boolean) => checksReport(ctx, jobs, checksGame(false, late, 300), 300, (j) => simmed(ctx, j, late));
      const on = report(true), off = report(false);
      expect(on.milkRuns).toBeGreaterThan(off.milkRuns);
      expect(on.chaseRuns).toBeLessThanOrEqual(off.chaseRuns);
    });

    it('on, a game replays bit for bit and every row of its log replays; a standard league\'s too', () => {
      for (const [world, j] of [[ctx, jobs[0]!], [std.ctx, std.jobs[0]!]] as const) {
        const a = played(startGameOf(world, j, checksGame(false, true, 300))).result;
        expect(JSON.stringify(a)).toBe(JSON.stringify(played(startGameOf(world, j, checksGame(false, true, 300))).result));
        expect(JSON.stringify(a)).not.toBe(JSON.stringify(simmed(world, j, false).result));
        expect(a.log!.games[0]!.late).toEqual({ ...DEFAULT_LATE_CONFIG, enabled: true });
        replays(a.log!);
      }
    });

    it('a standard league\'s caller with no clock mode calls as it always did', () => {
      const j = std.jobs[0]!, on = startGameOf(std.ctx, j, checksGame(false, true, 300)), off = startGameOf(std.ctx, j, checksGame(false, false, 300));
      // The first quarter has no clock mode: the two games are the same game until the clock first decides something.
      for (let i = 0; i < 12; i++) { expect(JSON.stringify(on.peek())).toBe(JSON.stringify(off.peek())); on.step(); off.step(); }
    });
  });
});

const startGameOf = (ctx: Omit<GameContext, 'game'>, job: GameJob, game: GameSimConfig): GameRun => startJob({ ...ctx, game, log: true }, job);

describe.runIf(process.env['LONG'] === '1')('measured (LONG=1)', () => {
  it('full league games with each switch on and off', () => {
    const rounds = Number(process.env['ROUNDS'] ?? 4), { ctx, jobs } = leagueJobs(true, rounds), std = leagueJobs(false, Math.max(1, rounds / 2));
    // Warm the engine before timing anything.
    checksReport(ctx, jobs.slice(0, 2), checksGame(false, false, 900, {}, {}, true));
    const rows: Record<string, unknown>[] = [];
    let offWin: (string | null)[] = [], offScores: string[] = [];
    for (const [name, world, js, g] of [
      ['adaptive off', ctx, jobs, checksGame(false, false, 900, {}, {}, true)], ['adaptive checks', ctx, jobs, checksGame(true, false, 900, {}, {}, true)], ['adaptive late', ctx, jobs, checksGame(false, true, 900, {}, {}, true)], ['adaptive both', ctx, jobs, checksGame(true, true, 900, {}, {}, true)],
      ['standard off', std.ctx, std.jobs, checksGame(false, false, 900, {}, {}, true)], ['standard checks', std.ctx, std.jobs, checksGame(true, false, 900, {}, {}, true)], ['standard late', std.ctx, std.jobs, checksGame(false, true, 900, {}, {}, true)],
    ] as const) {
      const r = checksReport(world, js, g);
      if (name.endsWith('off')) { offWin = r.winners; offScores = r.scores; }
      const { winners, scores, loaded, plain, ...rest } = r;
      rows.push({ name, ...rest, loaded: JSON.stringify(loaded), plain: JSON.stringify(plain), winnersChanged: winners.filter((x, i) => x !== offWin[i]).length, scoresChanged: scores.filter((x, i) => x !== offScores[i]).length });
    }
    rows.push({ name: 'paired: each checked snap played both ways', ...pairedChecks(ctx, jobs, checksGame(true, false, 900, {}, {}, true)) });
    console.table(rows);
    process.stdout.write(`\n${JSON.stringify(rows)}\n`);
  });
});
