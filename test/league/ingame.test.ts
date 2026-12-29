/**
 * Reading the game in front of you (docs/decisions/in_game_reads.md): in a league game both units count what the other
 * has called in this game into their estimate of what it will do now, and their own film says what beats it. One
 * mechanism for offense and defense, no engine table, no written rule. Off (`DEFAULT_INGAME_CONFIG.enabled`, on as shipped
 * since 2026-12-27;
 * then `next.ad.enabled`, `next.ao.enabled`, a side each) is the league before; `LONG=1` prints the measured numbers.
 */
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';
import { DEFAULT_GAME_CONFIG, deepMerge, type DefenseCall, type GameConfig } from '../../engine/src';
import { COL, coachingOf, isKickRow, kickCheck, recomputeKick, replayPlay, startGame, stateCheck, staffsOf, type GameRun, type GameSimConfig, type Warehouse } from '../../src/league';
import { DEFAULT_INGAME_CONFIG, SEEN_CALL, SEEN_PLAY, filmMemo, mixNow, playEdges, playWeightsNow, tendencyNow, type SeenSnap } from '../../src/league/adapt/ingame';
import { DEFAULT_ADAPTIVE_CONFIG } from '../../src/league/adapt/choose';
import { situationOf } from '../../src/league/adapt/epa';
import { callOfKey, PLAY_KINDS } from '../../src/league/playlog';
import { callCounter, callKey, playWeights, type TeamStaff } from '../../src/league/adapt/staff';
import { freshWorld, gamesReport, leagueJobs, oneCoverageDefense, onePlayOffense, played, readsGame, seasonedWorld } from './ingame_measure';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 240_000 });

const base = DEFAULT_GAME_CONFIG, K = { seasonSnaps: 60, sitSnaps: 20 };
const sum = (w: readonly number[]): number => w.reduce((a, b) => a + b, 0);
const seen = (n: number, sit: string, play: string, call: string): SeenSnap[] => Array.from({ length: n }, () => [sit, play, call] as const);

describe('the opponent\'s tendencies as of now: season film and today\'s counts, weighted by counts', () => {
  const season = { a: 30, b: 10 };
  it('the season counts for the chooser\'s own prior snaps, not a number of its own', () => {
    expect(DEFAULT_INGAME_CONFIG.seasonSnaps).toBe(DEFAULT_ADAPTIVE_CONFIG.priorSnaps);
    expect(DEFAULT_INGAME_CONFIG.sitSnaps).toBe(DEFAULT_ADAPTIVE_CONFIG.sitPriorSnaps);
  });

  it('no film of this game: nothing to read', () => {
    expect(tendencyNow(season, [], SEEN_PLAY, 'early-long', K)).toBeNull();
    expect(mixNow(season, [], 'early-long', () => { throw new Error('not asked'); }, K)).toBeNull();
  });

  it('is the documented blend, and sums to 1', () => {
    // 10 snaps today, all b: 4 in this situation, 6 in another.
    const film = [...seen(4, 'early-long', 'b', 'x'), ...seen(6, 'late-short', 'b', 'y')];
    const now = tendencyNow(season, film, SEEN_PLAY, 'early-long', K)!;
    const overallB = (60 * 0.25 + 10) / 70, overallA = (60 * 0.75) / 70;
    expect(now['b']).toBeCloseTo((20 * overallB + 4) / 24, 12);
    expect(now['a']).toBeCloseTo((20 * overallA) / 24, 12);
    expect(sum(Object.values(now))).toBeCloseTo(1, 12);
    // The other column of the same film: the calls.
    const calls = tendencyNow({}, film, SEEN_CALL, 'early-long', K)!;
    expect(calls['x']).toBeCloseTo((20 * 0.4 + 4) / 24, 12);
    expect(calls['y']).toBeCloseTo((20 * 0.6) / 24, 12);
  });

  it('accumulates: more of one play, more of the estimate; in the situation at hand, more still; a play never seen before comes in', () => {
    const share = (film: SeenSnap[], sit = 'early-long'): number => tendencyNow(season, film, SEEN_PLAY, sit, K)!['b']!;
    expect(share(seen(1, 'late-short', 'b', 'x'))).toBeGreaterThan(0.25);
    expect(share(seen(8, 'late-short', 'b', 'x'))).toBeGreaterThan(share(seen(2, 'late-short', 'b', 'x')));
    expect(share(seen(8, 'early-long', 'b', 'x'))).toBeGreaterThan(share(seen(8, 'late-short', 'b', 'x')));
    expect(share(seen(40, 'early-long', 'b', 'x'))).toBeLessThan(1);
    expect(tendencyNow(season, seen(3, 'early-long', 'new', 'x'), SEEN_PLAY, 'early-long', K)!['new']).toBeGreaterThan(0);
  });

  it('no season film of this opponent: the defense starts from the plays on its own film, and with none, from today alone', () => {
    const memo = filmMemo({ defense: { 'cover3+0|a': [30, 3], 'cover1+0|b': [10, -2], 'cover3+0@early-long': [99, 1] } });
    expect(memo.plays).toEqual({ a: 30, b: 10 });
    expect(memo.calls).toEqual({ 'cover3+0': 30, 'cover1+0': 10 });
    const film = seen(4, 'early-long', 'b', 'x');
    expect(mixNow({}, film, 'early-long', () => memo, K)).toEqual(tendencyNow(season, film, SEEN_PLAY, 'early-long', K));
    expect(mixNow({}, film, 'early-long', () => filmMemo({ defense: {} }), K)).toEqual({ b: 1 });
  });
});

/** A staff of the fresh league with the film given: what it believes beats what. */
const withFilm = (defense: TeamStaff['defense']): TeamStaff => ({ ...Object.values(coachingOf(freshWorld())!.staffs)[0]!, defense });
const sit = { down: 1, distance: 10, yardsToGoal: 60 }, sk = situationOf(sit, base);

describe('the defense: today\'s counts go into the opponent mix its chooser already weighs, and its own film values them', () => {
  // Its film: Cover 1 holds the inside zone and is beaten by slants; Cover 3 the other way.
  const staff = withFilm({ 'cover1+0|base.insideZone': [200, -60], 'cover3+0|base.insideZone': [200, 60], 'cover1+0|base.slants': [200, 60], 'cover3+0|base.slants': [200, -60] });
  const seasonMix = { 'base.insideZone': 50, 'base.slants': 50 };
  const count = (mix: Record<string, number> | null, cov: string): number => {
    let n = 0;
    for (let seed = 1; seed <= 300; seed++) if (callCounter(staff, sit, base, {}, seasonMix, seed, undefined, undefined, undefined, {}, mix).coverage === cov) n++;
    return n;
  };

  it('no film of the game is the call as it always was, and `note.own` is the call the season mix alone would make', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const plain = callCounter(staff, sit, base, {}, seasonMix, seed);
      expect(callCounter(staff, sit, base, {}, seasonMix, seed, undefined, undefined, undefined, {}, null)).toEqual(plain);
      // The mix as of now equal to the season's: the same call.
      expect(callCounter(staff, sit, base, {}, seasonMix, seed, undefined, undefined, undefined, {}, { ...seasonMix })).toEqual(plain);
      const note: { own?: Pick<DefenseCall, 'coverage' | 'blitzers'> } = {};
      const read = callCounter(staff, sit, base, {}, seasonMix, seed, undefined, undefined, undefined, note, { 'base.insideZone': 1 });
      expect(note.own).toEqual({ coverage: plain.coverage, blitzers: plain.blitzers });
      expect(read.packageId).toBe(plain.packageId);
    }
  });

  it('an offense that keeps running the inside zone meets more of what the film says holds it, more so the more it runs it; slants, the other way', () => {
    const zone = (n: number) => mixNow(seasonMix, seen(n, sk, 'base.insideZone', 'x'), sk, () => filmMemo(staff), K);
    const slants = mixNow(seasonMix, seen(20, sk, 'base.slants', 'x'), sk, () => filmMemo(staff), K);
    const none = count(null, 'cover1'), few = count(zone(4), 'cover1'), many = count(zone(20), 'cover1');
    expect(few).toBeGreaterThan(none);
    expect(many).toBeGreaterThan(few);
    expect(count(slants, 'cover1')).toBeLessThan(none);
    expect(count(slants, 'cover3')).toBeGreaterThan(count(null, 'cover3'));
    // Never every call: the chooser's floor and its prior still stand.
    expect(many).toBeLessThan(300);
  });

  it('a staff with no film of its own is not moved by anything it sees', () => {
    const blank = withFilm({});
    for (let seed = 1; seed <= 60; seed++) expect(callCounter(blank, sit, base, {}, seasonMix, seed, undefined, undefined, undefined, {}, { 'base.insideZone': 1 })).toEqual(callCounter(blank, sit, base, {}, seasonMix, seed));
  });
});

describe('the offense: the same counts of the defense\'s calls, valued by the same film', () => {
  // The league usually calls Cover 3 and Cover 1 evenly; the inside zone beats Cover 3, slants beat Cover 1.
  const staff = withFilm({ 'cover1+0|base.insideZone': [200, -60], 'cover3+0|base.insideZone': [200, 60], 'cover1+0|base.slants': [200, 60], 'cover3+0|base.slants': [200, -60] });
  const memo = filmMemo(staff), at = (id: string): number => staff.book.findIndex((e) => e.program.id === id);

  it('no film of the game: its own weights; a staff with no film: not moved', () => {
    expect(playWeightsNow(staff, sit, sk, base, [], memo, K)).toBeNull();
    const blank = withFilm({});
    expect(playWeightsNow(blank, sit, sk, base, seen(30, sk, 'p', 'cover1+0'), filmMemo(blank), K)).toEqual(playWeights(blank, sit, base));
  });

  it('a play gains what its film says it makes against the calls made today beyond the usual, and a play with no film gains nothing', () => {
    const now = tendencyNow(memo.calls, seen(20, sk, 'p', 'cover1+0'), SEEN_CALL, sk, K)!, e = playEdges(staff, now, memo);
    // By hand: the share of Cover 1 now less the usual half, times what each play makes against it less its mean (0).
    const up = now['cover1+0']! - 0.5, cell = 60 / 220;
    expect(e[at('base.slants')]).toBeCloseTo(up * cell - up * -cell, 12);
    expect(e[at('base.insideZone')]).toBeCloseTo(-(up * cell - up * -cell), 12);
    expect(e.filter((x) => x !== 0).length).toBe(2);
    // The usual mix shown again changes nothing.
    expect(playEdges(staff, { 'cover1+0': 0.5, 'cover3+0': 0.5 }, memo).every((x) => x === 0)).toBe(true);
  });

  it('a defense that keeps showing Cover 1 gets more slants and less inside zone, more so the more it shows; Cover 3, the other way; the weights still sum to 1', () => {
    const w0 = playWeights(staff, sit, base);
    const w = (call: string, n: number): number[] => playWeightsNow(staff, sit, sk, base, seen(n, sk, 'p', call), memo, K)!;
    expect(w('cover1+0', 4)[at('base.slants')]).toBeGreaterThan(w0[at('base.slants')]!);
    expect(w('cover1+0', 20)[at('base.slants')]).toBeGreaterThan(w('cover1+0', 4)[at('base.slants')]!);
    expect(w('cover1+0', 20)[at('base.insideZone')]).toBeLessThan(w0[at('base.insideZone')]!);
    expect(w('cover3+0', 20)[at('base.insideZone')]).toBeGreaterThan(w0[at('base.insideZone')]!);
    expect(w('cover3+0', 20)[at('base.slants')]).toBeLessThan(w0[at('base.slants')]!);
    expect(sum(w('cover1+0', 20))).toBeCloseTo(1, 9);
  });
});

/** Every row of a finished game's log replays to the check it was logged with. */
function replays(wh: Warehouse): void {
  for (let i = 0; i < wh.plays.length; i++) {
    const k = isKickRow(wh.plays[i]!) ? recomputeKick(wh, i) : null;
    expect(k ? kickCheck(k.kick, k.after) : stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
  }
}

describe('a league game with the reads on', () => {
  const f = smallFranchise(11), t = f.league.teams.map((x) => x.id), w = seasonedWorld(), c = coachingOf(w)!;
  const standard = (ad: boolean, ao: boolean, league = true): GameRun => startGame(f, t[0]!, t[1]!, 77, { config: readsGame(ad, ao, 240, league), log: true });
  const adaptiveWith = (config: GameSimConfig): GameRun => startGame(w.franchise, t[2]!, t[3]!, 78, { config, log: true, staffs: staffsOf(c, t[2]!, t[3]!)!, ep: c.ep });
  const adaptive = (ad: boolean, ao: boolean, league = true): GameRun => adaptiveWith(readsGame(ad, ao, 240, league));
  /** A game's film as its log has it: each scrimmage row's situation, play and call, by the team with the ball. */
  const filmOfLog = (wh: Warehouse, run: GameRun): [SeenSnap[], SeenSnap[]] => {
    const out: [SeenSnap[], SeenSnap[]] = [[], []];
    for (const r of wh.plays) {
      if (isKickRow(r) || PLAY_KINDS[r[COL.kind]!] !== 'scrimmage') continue;
      const pr = wh.programs[r[COL.program]!]!, dc = callOfKey(wh.calls[r[COL.call]!]!);
      out[r[COL.offense] as 0 | 1].push([situationOf({ down: r[COL.down]!, distance: r[COL.distance]! }, run.view().base), pr.kind === 'program' ? pr.program.id : pr.id, `${dc.coverage}+${dc.blitzers}`]);
    }
    return out;
  };

  /**
   * A game played to the end once, for the tests that only read it (the run, its result as played, and that result
   * written out as it was then). A game compared with it for being the same is always its own run.
   */
  const once = (make: () => GameRun) => {
    let g: (ReturnType<typeof played> & { run: GameRun; json: string }) | undefined;
    return () => (g ??= (() => { const run = make(), p = played(run); return { ...p, run, json: JSON.stringify(p.result) }; })());
  };
  const bothOn = once(() => adaptive(true, true)), bothOff = once(() => adaptive(false, false));

  it('adaptive: both teams read on both sides of the ball, every row replays bit for bit, and the film is what the log says was played', () => {
    const { run, result, reads } = bothOn(), wh = result.log!;
    expect(reads).not.toBeNull();
    for (const team of reads!) {
      expect(team.offense[0]).toBeGreaterThan(5);
      expect(team.defense[0]).toBeGreaterThan(5);
    }
    // The reads changed calls on both sides of the ball, for somebody; never most of them: a staff is still itself.
    for (const side of ['offense', 'defense'] as const) {
      const calls = reads![0][side][0] + reads![1][side][0], changed = reads![0][side][1] + reads![1][side][1];
      expect(changed).toBeGreaterThan(0);
      expect(changed).toBeLessThan(calls / 2);
    }
    replays(wh);
    expect(run.view().film).toEqual(filmOfLog(wh, run));
    // No layer of its own: the read only moves the call, so the log holds the same kinds of layers as with it off.
    expect(wh.layers.some((l) => l.includes('biteMs'))).toBe(false);
  });

  it('adaptive: stepped with a look ahead before every step, and played live with the sim\'s inputs, it is the straight game', () => {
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

  it('adaptive: off, nothing is read or kept, and one switch is one side of the ball', () => {
    const r = bothOff(), off = r.run;
    expect(r.reads).toBeNull();
    expect(off.view().film).toEqual([[], []]);
    const ad = played(adaptive(true, false)).reads!, ao = played(adaptive(false, true)).reads!;
    expect(ad[0].offense[0] + ad[1].offense[0]).toBe(0);
    expect(ad[0].defense[0] + ad[1].defense[0]).toBeGreaterThan(10);
    expect(ao[0].defense[0] + ao[1].defense[0]).toBe(0);
    expect(ao[0].offense[0] + ao[1].offense[0]).toBeGreaterThan(10);
  });

  it('a league with no staffs has no film of its own to value a read with: on is off, bit for bit, log and all', () => {
    const on = standard(true, true), a = played(on);
    expect(a.reads).toBeNull();
    expect(on.view().film).toEqual([[], []]);
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(played(standard(true, true, false)).result));
    expect(a.result.log!.games[0]!.ingame).toBeUndefined();
  });

  it('a new league\'s staffs have no film yet: they keep the game\'s film and read it, and no call moves', () => {
    const fw = freshWorld(), fc = coachingOf(fw)!;
    const start = (league: boolean): GameRun => startGame(fw.franchise, t[2]!, t[3]!, 78, { config: readsGame(true, true, 240, league), staffs: staffsOf(fc, t[2]!, t[3]!)!, ep: fc.ep });
    const on = played(start(true));
    for (const team of on.reads!) { expect(team.offense[0]).toBeGreaterThan(5); expect(team.offense[1]).toBe(0); expect(team.defense[1]).toBe(0); }
    expect(JSON.stringify(on.result)).toBe(JSON.stringify(played(start(false)).result));
  });

  /** A run stepped until its next step is a scrimmage snap, after at least `n` steps. */
  const atSnap = (run: GameRun, n: number) => {
    for (let i = 0; i < n; i++) run.step();
    for (;;) { const p = run.peek()!; if (p.kind === 'snap') return p; run.step(); }
  };

  it('ships on; with the league\'s own switch false both sides\' switches on read nothing: the game is the league before; a config that does not say is the shipped one', () => {
    expect(DEFAULT_INGAME_CONFIG.enabled).toBe(true);
    const off = adaptiveWith({ ...readsGame(true, true, 240), ingame: { ...DEFAULT_INGAME_CONFIG, enabled: false } });
    const a = played(off), on = bothOn().json;
    expect(a.reads).toBeNull();
    expect(off.view().film).toEqual([[], []]);
    expect(a.result.log!.games[0]!.ingame).toBeUndefined();
    expect(JSON.stringify(a.result)).not.toBe(on);
    // Off is the game with neither side's switch on, play for play (the log differs only by the engine switches it records).
    const neither = bothOff().result;
    expect(JSON.stringify(a.result.log!.plays)).toBe(JSON.stringify(neither.log!.plays));
    // The tape too. With the one expected-points table on (as shipped since 2026-12-27, docs/decisions/switch_on_3.md)
    // a tape keeps its expected-points film under a name made from the game's engine overrides (`epRulesKey`), and
    // these two games' overrides differ by the two switches: the tapes are the same but for that name. With the table
    // stated off there is no such name, and the tapes are the same to the byte, as before.
    const unnamed = (t: typeof neither.tape): unknown => ({ ...t, epBy: Object.values(t.epBy ?? {}) });
    expect(Object.keys(a.result.tape.epBy ?? {})).not.toEqual(Object.keys(neither.tape.epBy ?? {}));
    expect(JSON.stringify(unnamed(a.result.tape))).toBe(JSON.stringify(unnamed(neither.tape)));
    const noTable = { ...DEFAULT_ONE_EP, enabled: false };
    const plainOff = played(adaptiveWith({ ...readsGame(true, true, 240), ingame: { ...DEFAULT_INGAME_CONFIG, enabled: false }, oneEp: noTable })).result;
    expect(JSON.stringify(plainOff.tape)).toBe(JSON.stringify(played(adaptiveWith({ ...readsGame(false, false, 240), oneEp: noTable })).result.tape));
    // A config with no `ingame` is the shipped default, written out or not.
    const absent = (() => { const { ingame: _i, ...rest } = readsGame(true, true, 240); return adaptiveWith(rest); })();
    const shipped = adaptiveWith({ ...readsGame(true, true, 240), ingame: DEFAULT_INGAME_CONFIG }), written = JSON.stringify(played(shipped).result);
    expect(JSON.stringify(played(absent).result)).toBe(written);
    expect(written).toBe(on);
  });

  it('the film a view hands out is a frozen copy: a caller cannot write the game\'s film, and a later step does not change an earlier view', () => {
    const run = adaptive(true, true);
    atSnap(run, 12);
    const v = run.view(), before = JSON.stringify(v.film);
    expect(Object.isFrozen(v.film) && Object.isFrozen(v.film[0]) && Object.isFrozen(v.film[1])).toBe(true);
    expect(() => (v.film[0] as SeenSnap[]).push(['x', 'y', 'z'])).toThrow();
    const untouched = adaptive(true, true);
    atSnap(untouched, 12);
    for (let i = 0; i < 8; i++) { run.step(); untouched.step(); }
    expect(JSON.stringify(v.film)).toBe(before);
    expect(run.view().film[0].length + run.view().film[1].length).toBeGreaterThan(v.film[0].length + v.film[1].length);
    expect(JSON.stringify(run.view().film)).toBe(JSON.stringify(untouched.view().film));
  });

  it('the log\'s game row keeps the read\'s settings when a unit read, and the game simulated again from the row is the same game', () => {
    const tuned = { ...readsGame(true, true, 240), ingame: { enabled: true, seasonSnaps: 30, sitSnaps: 10 } };
    const first = played(adaptiveWith(tuned)).result, row = first.log!.games[0]!;
    expect(row.ingame).toEqual({ enabled: true, seasonSnaps: 30, sitSnaps: 10 });
    // Not the default settings' game: the row's settings are what made it.
    expect(JSON.stringify(first)).not.toBe(bothOn().json);
    const again = startGame(w.franchise, row.home, row.away, row.seed, { config: { ...readsGame(false, false, 900, false), engine: deepMerge(row.engine[0] as GameConfig, row.engine[1] as GameConfig), ingame: row.ingame! }, log: true, staffs: staffsOf(c, row.home, row.away)!, ep: c.ep });
    expect(JSON.stringify(played(again).result)).toBe(JSON.stringify(first));
  });

  it('a snap a person plays on offense is the screen\'s to read: the league reads neither side of it', () => {
    const run = adaptive(true, true), p = atSnap(run, 12), before = JSON.stringify(run.view().reads);
    run.step({ team: p.snap.offense, play: p.snap.playId });
    expect(JSON.stringify(run.view().reads)).toBe(before);
  });

  it('a person\'s defensive call is his own, and the offense across from him still reads the game: its play does not move when he calls', () => {
    const run = adaptive(true, true), p = atSnap(run, 12), before = run.view().reads!, them = p.snap.offense, me = them === 0 ? 1 : 0;
    const call = { packageId: p.snap.defense.packageId, coverage: 'runBlitz' as const, blitzers: 1 };
    const lined = run.peek({ team: me, defense: call })!;
    expect(lined.kind === 'snap' && lined.snap.playId).toBe(p.snap.playId);
    expect(lined.kind === 'snap' && lined.snap.defense).toEqual(call);
    run.step({ team: me, defense: call });
    const after = run.view().reads!;
    expect(after[them].offense[0]).toBe(before[them].offense[0] + 1);
    expect(after[me].defense).toEqual(before[me].defense);
    // The screen's own caller picking for them (`theirPlay`) is the read on that snap: the league adds none.
    const q = atSnap(run, 0), at = run.view().reads!, t = q.snap.offense;
    run.step({ team: t === 0 ? 1 : 0, theirPlay: q.snap.playId });
    expect(run.view().reads![t].offense).toEqual(at[t].offense);
  });

  it('an override with only inputs, only layers, or `against`: the offense still reads, the defense facing a person\'s snap does not, and every row replays', () => {
    const run = adaptive(true, true);
    const each: ((p: Extract<ReturnType<GameRun['peek']>, { kind: 'snap' }>) => Parameters<GameRun['step']>[0])[] = [
      (p) => ({ team: p.snap.offense, inputs: [...p.snap.inputs, { tick: 30, input: { type: 'scramble' } }] }),
      (p) => ({ team: p.snap.offense, layers: [{ yac: { lateral: { aiChancePerTick: 0.02 } } }] }),
      (p) => ({ team: p.snap.offense, against: { packageId: p.snap.defense.packageId, coverage: 'cover3', blitzers: 0 } }),
    ];
    let k = 0;
    for (const make of each) {
      // A snap of an offense with film of this game on it (so both units across it have something to read).
      let p = atSnap(run, 6);
      while (!run.view().film[p.snap.offense].length) p = atSnap(run, 1);
      const o = p.snap.offense, d = o === 0 ? 1 : 0, before = run.view().reads!, ov = make(p)!;
      // The look ahead with the override is the snap the step plays: the offense's play is its own read's, either way.
      const lined = run.peek(ov)!;
      expect(lined.kind === 'snap' && lined.snap.playId).toBe(p.snap.playId);
      if (ov.against) expect(lined.kind === 'snap' && lined.snap.defense).toEqual(ov.against);
      const filmed = run.view().film[o].length;
      run.step(ov);
      const after = run.view().reads!;
      expect(after[o].offense[0]).toBe(before[o].offense[0] + 1);
      expect(after[d].defense).toEqual(before[d].defense);
      // The snap is on the game's film whoever called it, with the call that was played.
      expect(run.view().film[o].length).toBe(filmed + 1);
      if (ov.against) expect(run.view().film[o][filmed]![2]).toBe('cover3+0');
      k++;
    }
    expect(k).toBe(3);
    while (!run.step().done);
    const wh = run.finish().log!;
    replays(wh);
    expect(run.view().film).toEqual(filmOfLog(wh, run));
  });
});

/** What the film said of the calls made, with the read off and on, and what came of them (per snap). */
const habit = (off: { film: number; snaps: number; yards: number; epa: number }, on: { film: number; snaps: number; yards: number; epa: number; changed: number; calls: number }): string =>
  `film ${off.film.toFixed(4)} to ${on.film.toFixed(4)}; yards a snap ${(off.yards / off.snaps).toFixed(2)} to ${(on.yards / on.snaps).toFixed(2)}; EPA a snap ${(off.epa / off.snaps).toFixed(3)} to ${(on.epa / on.snaps).toFixed(3)}; snaps ${off.snaps}, ${on.snaps}; calls changed ${on.changed}/${on.calls}`;
const PLAYS = ['base.insideZone', 'base.power', 'base.slants', 'base.mesh', 'base.fourVerticals', 'base.paBoot'], COVERAGES = ['cover3', 'runBlitz', 'cover1', 'quarters', 'tampa'] as const;

/**
 * A habit is found and schemed for: what this asserts is the mechanism, not the scoreboard. With the read on, the calls
 * a staff makes against a habit are ones its OWN film rates better against it than the calls it made with the read off.
 * Whether that film is right about the field is measured, not asserted (`LONG=1`, docs/decisions/in_game_reads.md).
 */
describe('a habit is found and schemed for, by the staff\'s own film', () => {
  const seeds = [101, 114];
  it('an offense that calls one play every snap meets calls the defense\'s film says allow less against it: over all six plays, and most of them one by one', () => {
    let off = 0, on = 0, better = 0, changed = 0;
    for (const play of PLAYS) {
      const a = onePlayOffense(play, seeds, readsGame(false, false, 300)), b = onePlayOffense(play, seeds, readsGame(true, false, 300));
      off += a.film; on += b.film; changed += b.changed; if (b.film < a.film) better++;
    }
    expect(changed).toBeGreaterThan(0);
    expect(on).toBeLessThan(off);
    expect(better).toBeGreaterThanOrEqual(4);
  });

  it('a defense that shows one coverage every snap meets plays the offense\'s film says make more against it: over all five coverages, and most of them one by one', () => {
    let off = 0, on = 0, better = 0, changed = 0;
    for (const cov of COVERAGES) {
      const a = oneCoverageDefense(cov, seeds, readsGame(false, false, 300)), b = oneCoverageDefense(cov, seeds, readsGame(false, true, 300));
      expect(b.shown).toBeGreaterThan(0.85);
      off += a.film; on += b.film; changed += b.changed; if (b.film > a.film) better++;
    }
    expect(changed).toBeGreaterThan(0);
    expect(on).toBeGreaterThan(off);
    expect(better).toBeGreaterThanOrEqual(3);
  });
});

describe.runIf(process.env['LONG'])('measured (LONG=1)', () => {
  const seeds = Array.from({ length: Number(process.env['N'] ?? 8) }, (_, i) => 101 + i * 13);
  it('full league games, on and off', () => {
    for (const adaptive of [true, false]) {
      const { ctx, jobs } = leagueJobs(adaptive, Number(process.env['ROUNDS'] ?? 4));
      for (const [ad, ao] of [[false, false], [true, true], [true, false], [false, true]] as const) console.log(adaptive ? 'adaptive' : 'standard', `defense reads ${ad} offense reads ${ao}`, JSON.stringify(gamesReport(ctx, jobs, readsGame(ad, ao))));
    }
  }, 6_000_000);
  it('an offense with one play', () => {
    for (const play of PLAYS) console.log(play, habit(onePlayOffense(play, seeds, readsGame(false, false, 450)), onePlayOffense(play, seeds, readsGame(true, false, 450))));
  }, 6_000_000);
  it('a defense with one coverage', () => {
    for (const cov of COVERAGES) { const on = oneCoverageDefense(cov, seeds, readsGame(false, true, 450)); console.log(cov, habit(oneCoverageDefense(cov, seeds, readsGame(false, false, 450)), on), `shown ${(100 * on.shown!).toFixed(0)}%`); }
  }, 6_000_000);
});
