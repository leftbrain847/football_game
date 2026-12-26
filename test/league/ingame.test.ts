/**
 * Reading the game in front of you (docs/decisions/in_game_reads.md): in a league game both units read what the other
 * has shown in this game, with the engine's Smarter defense and Smarter offense, as a tilt on the staff's own weights.
 * Off (`next.ad.enabled`, `next.ao.enabled`) is the league before; `LONG=1` prints the measured numbers.
 */
import { describe, expect, it, vi } from 'vitest';
import { COVERAGE_TYPES, DEFAULT_GAME_CONFIG, adRead, deepMerge, type AdSnap, type AoSnap, type AoView, type DefenseCall, type GameConfig } from '../../engine/src';
import { COL, coachingOf, isKickRow, kickCheck, recomputeKick, replayPlay, startGame, stateCheck, type GameRun, type Warehouse } from '../../src/league';
import { DEFAULT_INGAME_CONFIG, adLean, aoSnapOf, aoStaffWeights, shapeOfProgram, staffBook, steppedRead } from '../../src/league/adapt/ingame';
import { callCounter, type CallLean } from '../../src/league/adapt/staff';
import { aoHistory } from '../../src/game/next/ao_calls';
import { freshWorld, gamesReport, leagueJobs, oneCoverageDefense, onePlayOffense, played, readsGame } from './ingame_measure';
import { smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 120_000 });

const base = DEFAULT_GAME_CONFIG, L = base.next.ad.learn, AO = base.next.ao;
const runs = (n: number): AdSnap[] => Array.from({ length: n }, () => ({ band: 'medium', kind: 'run', concept: 'base.insideZone', side: 0, to: null, yards: 4 }));
const options = COVERAGE_TYPES.map((coverage) => ({ coverage, blitzers: 0 })), even = options.map(() => 1);
const sum = (w: readonly number[]): number => w.reduce((a, b) => a + b, 0);
const at = (w: readonly number[], c: string): number => w[options.findIndex((o) => o.coverage === c)]!;

describe('the defense reads what this offense has shown in this game', () => {
  it('no film: the staff\'s weights come back as they were', () => {
    const { read, lean } = adLean([], { distance: 10 }, base, L);
    expect(read.sure).toBe(0);
    expect(lean(options, [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5])).toEqual([3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5]);
  });

  it('the read accumulates: more of one kind, a surer read and a harder tilt', () => {
    const few = adLean(runs(3), { distance: 10 }, base, L), many = adLean(runs(16), { distance: 10 }, base, L);
    expect(few.read.sure).toBeGreaterThan(0);
    expect(many.read.sure).toBeGreaterThan(few.read.sure);
    expect(many.read.key).toBe('run');
    expect(at(many.lean(options, even), 'runBlitz')).toBeGreaterThan(at(few.lean(options, even), 'runBlitz'));
  });

  it('the tilt moves weight to the calls that hold what is coming, keeps the total, and leaves the rest of each weight the staff\'s', () => {
    const { read, lean } = adLean(runs(16), { distance: 10 }, base, L), w = lean(options, even), m = read.sure * L.maxSwap;
    expect(sum(w)).toBeCloseTo(sum(even), 9);
    // Against the run: the run blitz and Cover 1 allow the least (`holds`), Quarters and the trap the most.
    expect(at(w, 'runBlitz')).toBeGreaterThan(1);
    expect(at(w, 'cover1')).toBeGreaterThan(1);
    expect(at(w, 'quarters')).toBeLessThan(1);
    expect(at(w, 'trap')).toBeLessThan(1);
    for (const x of w) expect(x).toBeGreaterThanOrEqual(1 - m - 1e-12);
    // It reads the film it is given: the same snaps as deep throws lean the other way.
    const deep = adLean(runs(16).map((s) => ({ ...s, kind: 'deep' as const })), { distance: 10 }, base, L).lean(options, even);
    expect(at(deep, 'runBlitz')).toBeLessThanOrEqual(1);
    expect(at(deep, 'quarters')).toBeGreaterThan(1);
  });

  it('a league defense leans in whole steps: a lean under half a step is none, and the call\'s tilt still reads the film as it is', () => {
    const read = adLean(runs(16), { distance: 10 }, base, L).read, s = steppedRead(read, { leanSteps: 10 });
    expect(s.keyBy * 10).toBeCloseTo(Math.round(read.keyBy * 10), 9);
    expect(s.key).toBe('run');
    expect({ ...s, keyBy: 0, side: 0 }).toEqual({ ...read, keyBy: 0, side: 0 });
    expect(steppedRead({ ...read, keyBy: 0.04, side: -0.04 }, { leanSteps: 10 })).toMatchObject({ key: null, keyBy: 0, side: 0 });
    expect(steppedRead({ ...read, keyBy: 0.26, side: -0.26 }, { leanSteps: 10 })).toMatchObject({ key: 'run', keyBy: 0.3, side: -0.3 });
    expect(steppedRead(read, { leanSteps: 0 })).toBe(read);
  });

  it('is the engine\'s own read of the film (`adRead`), not another', () => {
    expect(adLean(runs(9), { distance: 3 }, base, L).read).toEqual(adRead(runs(9), { distance: 3 }, base, L));
  });

  it('a staff\'s call: no lean and a lean that changes nothing are the same call, and `note.own` is the call without it', () => {
    const w = freshWorld(), staff = Object.values(coachingOf(w)!.staffs)[0]!, sit = { down: 1, distance: 10, yardsToGoal: 60 };
    const same: CallLean = (_o, x) => [...x];
    let changed = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const plain = callCounter(staff, sit, base, {}, {}, seed);
      expect(callCounter(staff, sit, base, {}, {}, seed, undefined, undefined, undefined, {}, same)).toEqual(plain);
      const note: { own?: Pick<DefenseCall, 'coverage' | 'blitzers'> } = {};
      const leaned = callCounter(staff, sit, base, {}, {}, seed, undefined, undefined, undefined, note, adLean(runs(16), sit, base, L).lean);
      expect(note.own).toEqual({ coverage: plain.coverage, blitzers: plain.blitzers });
      expect(leaned.packageId).toBe(plain.packageId);
      if (leaned.coverage !== plain.coverage || leaned.blitzers !== plain.blitzers) changed++;
    }
    // Sixteen straight runs change some calls, never all of them: the staff is still itself.
    expect(changed).toBeGreaterThan(3);
    expect(changed).toBeLessThan(45);
  });
});

describe('the offense reads what this defense has shown in this game', () => {
  const w = freshWorld(), staff = Object.values(coachingOf(w)!.staffs)[0]!, sit = { down: 1, distance: 10, yardsToGoal: 60 };
  const book = staffBook(staff, sit, base);
  const view = (history: readonly AoSnap[]): AoView => ({ seed: 7, gameSeed: 1, down: 1, distance: 10, yardsToGoal: 60, lead: 0, clock: null, kicks: true, drivePlays: 3, suddenChange: false, men: [], history });
  const shown = (coverage: AoSnap['coverage'], n: number): AoSnap[] => Array.from({ length: n }, (_, i) => aoSnapOf(shapeOfProgram(staff.book[i % staff.book.length]!.program), { coverage, blitzers: 0 }, { down: 1, distance: 10 }, 4, 0));
  const share = (ws: readonly number[], kind: 'run' | 'pass'): number => ws.reduce((a, x, i) => a + (book[i]!.kind === kind ? x : 0), 0) / sum(ws);

  it('the book is the staff\'s own weights from the one chooser, and a book with nothing to call keeps its call', () => {
    expect(sum(book.map((p) => p.prior))).toBeCloseTo(1, 9);
    expect(aoStaffWeights(view([]), book.map((p) => ({ ...p, prior: 0 })), AO, base)).toBeNull();
  });

  it('the read accumulates and tilts: the same snaps met by run blitzes bring more passes than met by Cover 3, more so the more are shown', () => {
    // The same plays called in the same order, so the script, the set-ups and the repeats are the same: only what was shown differs.
    const gap = (n: number): number => share(aoStaffWeights(view(shown('runBlitz', n)), book, AO, base)!, 'pass') - share(aoStaffWeights(view(shown('cover3', n)), book, AO, base)!, 'pass');
    expect(gap(0)).toBe(0);
    expect(gap(4)).toBeGreaterThan(0);
    expect(gap(16)).toBeGreaterThan(gap(4));
  });

  it('a snap on film is what a play log row gives back: yards and EPA to hundredths', () => {
    const s = aoSnapOf({ id: 'p', key: 'power', kind: 'run' }, { coverage: 'cover3', blitzers: 1 }, { down: 2, distance: 6 }, 3.14159, -27, 'x1');
    expect(s).toEqual({ id: 'p', key: 'power', kind: 'run', target: 'x1', coverage: 'cover3', blitzers: 1, down: 2, distance: 6, yards: 3.14, epa: -0.27 });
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
  const f = smallFranchise(11), t = f.league.teams.map((x) => x.id), w = freshWorld(), c = coachingOf(w)!;
  const standard = (ad: boolean, ao: boolean): GameRun => startGame(f, t[0]!, t[1]!, 77, { config: readsGame(ad, ao, 240), log: true });
  const adaptive = (ad: boolean, ao: boolean): GameRun => startGame(w.franchise, t[2]!, t[3]!, 78, { config: readsGame(ad, ao, 240), log: true, staffs: [{ staff: c.staffs[t[2]!]!, opponentMix: {} }, { staff: c.staffs[t[3]!]!, opponentMix: {} }], ep: c.ep });

  for (const [name, start] of [['standard', standard], ['adaptive', adaptive]] as const) {
    it(`${name}: both teams read, every row replays bit for bit, and the film is what the log says was played`, () => {
      const run = start(true, true), { result, reads } = played(run), wh = result.log!;
      expect(reads).not.toBeNull();
      for (const team of reads!) {
        expect(team.offense[0]).toBeGreaterThan(5);
        expect(team.defense[0]).toBeGreaterThan(5);
        // A defense keys on what it has read on most snaps once it has film.
        expect(team.defense[2]).toBeGreaterThan(0);
      }
      // The reads changed calls on both sides of the ball, for somebody.
      expect(reads![0].offense[1] + reads![1].offense[1]).toBeGreaterThan(0);
      expect(reads![0].defense[1] + reads![1].defense[1]).toBeGreaterThan(0);
      replays(wh);
      const v = run.view();
      for (const team of [0, 1] as const) expect(v.film.ao[team]).toEqual(aoHistory(wh, team, v.base));
    });

    it(`${name}: stepped with a look ahead before every step, and played live with the sim's inputs, it is the straight game`, () => {
      const straight = JSON.stringify(played(start(true, true)).result);
      const peeked = start(true, true);
      for (;;) { const p = peeked.peek(); const s = peeked.step(); if (p && p.kind === 'snap') expect(s.n).toBe(p.n); if (s.done) break; }
      expect(JSON.stringify(peeked.finish())).toBe(straight);
      const live = start(true, true);
      for (;;) {
        const g = live.live();
        let r = g.next();
        while (!r.done) r = g.next(r.value.inputs);
        if (r.value.done) break;
      }
      expect(JSON.stringify(live.finish())).toBe(straight);
    });

    it(`${name}: off, nothing is read or kept, and one switch is one side of the ball`, () => {
      const off = start(false, false), r = played(off);
      expect(r.reads).toBeNull();
      expect(off.view().film).toEqual({ ad: [[], []], ao: [[], []] });
      const ad = played(start(true, false)).reads!, ao = played(start(false, true)).reads!;
      expect(ad[0].offense[0] + ad[1].offense[0]).toBe(0);
      expect(ad[0].defense[0] + ad[1].defense[0]).toBeGreaterThan(10);
      expect(ao[0].defense[0] + ao[1].defense[0]).toBe(0);
      expect(ao[0].offense[0] + ao[1].offense[0]).toBeGreaterThan(10);
    });
  }

  /** A run stepped until its next step is a scrimmage snap, after at least `n` steps. */
  const atSnap = (run: GameRun, n: number) => {
    for (let i = 0; i < n; i++) run.step();
    for (;;) { const p = run.peek()!; if (p.kind === 'snap') return p; run.step(); }
  };

  it('ships off: the league\'s own switch is false, and with it off both features on read nothing and write no layer', () => {
    expect(DEFAULT_INGAME_CONFIG.enabled).toBe(false);
    const shipped = startGame(f, t[0]!, t[1]!, 77, { config: { ...readsGame(true, true, 240), ingame: DEFAULT_INGAME_CONFIG }, log: true });
    const asMain = (() => { const { ingame: _i, ...rest } = readsGame(true, true, 240); return startGame(f, t[0]!, t[1]!, 77, { config: rest, log: true }); })();
    const a = played(shipped), b = played(asMain);
    expect(a.reads).toBeNull();
    expect(shipped.view().film).toEqual({ ad: [[], []], ao: [[], []] });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(JSON.stringify(a.result)).not.toBe(JSON.stringify(played(standard(true, true)).result));
    expect(played(startGame(f, t[0]!, t[1]!, 77, { config: readsGame(true, true, 240, false), log: true })).reads).toBeNull();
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
});

const perSnap = (u: { snaps: number; yards: number; epa: number }): { yards: number; epa: number } => ({ yards: u.yards / u.snaps, epa: u.epa / u.snaps });

describe('a habit is found and schemed for', () => {
  const seeds = [101, 114, 127, 140];
  it('an offense that calls one run every snap gains less against a defense that reads it', () => {
    const off = perSnap(onePlayOffense('base.insideZone', seeds, readsGame(false, false, 450))), on = perSnap(onePlayOffense('base.insideZone', seeds, readsGame(true, false, 450)));
    expect(on.yards).toBeLessThan(off.yards - 0.5);
    expect(on.epa).toBeLessThan(off.epa);
  });

  it('a defense that shows one call every snap is beaten more by an offense that reads it', () => {
    const off = perSnap(oneCoverageDefense('runBlitz', seeds, readsGame(false, false, 450))), on = perSnap(oneCoverageDefense('runBlitz', seeds, readsGame(false, true, 450)));
    expect(on.epa).toBeGreaterThan(off.epa);
  });
});

describe.runIf(process.env['LONG'])('measured (LONG=1)', () => {
  const show = (u: { snaps: number; yards: number; epa: number; turnovers: number; changed: number; calls: number; shown?: number }): string =>
    `snaps ${u.snaps}, yards a snap ${(u.yards / u.snaps).toFixed(2)}, EPA a snap ${(u.epa / u.snaps).toFixed(3)}, turnovers ${u.turnovers}, calls changed ${u.changed}/${u.calls}${u.shown !== undefined ? `, shown ${(100 * u.shown).toFixed(0)}%` : ''}`;
  const seeds = Array.from({ length: Number(process.env['N'] ?? 8) }, (_, i) => 101 + i * 13);
  it('full league games, on and off', () => {
    for (const adaptive of [true, false]) {
      const { ctx, jobs } = leagueJobs(adaptive, adaptive ? 2 : 1);
      for (const [ad, ao] of [[false, false], [true, true], [true, false], [false, true]] as const) console.log(adaptive ? 'adaptive' : 'standard', `ad ${ad} ao ${ao}`, JSON.stringify(gamesReport(ctx, jobs, readsGame(ad, ao))));
    }
  }, 3_000_000);
  it('an offense with one play', () => {
    for (const play of ['base.insideZone', 'base.power', 'base.slants', 'base.mesh', 'base.fourVerticals', 'base.paBoot']) for (const ad of [false, true]) console.log(play, `ad ${ad}:`, show(onePlayOffense(play, seeds, readsGame(ad, false, 450))));
  }, 3_000_000);
  it('a defense with one coverage', () => {
    for (const cov of ['cover3', 'runBlitz', 'cover1', 'quarters', 'tampa'] as const) for (const ao of [false, true]) console.log(cov, `ao ${ao}:`, show(oneCoverageDefense(cov, seeds, readsGame(false, ao, 450))));
  }, 3_000_000);
});

// Kept in view of the engine's own config so a renamed table fails here, not in a long run.
describe('the numbers are the engine\'s', () => {
  it('reads the engine\'s own tables and switches', () => {
    const on = deepMerge(base, readsGame(true, true).engine as Partial<GameConfig>);
    expect(on.next.ad.enabled && on.next.ao.enabled).toBe(true);
    expect(Object.keys(L.holds).sort()).toEqual([...COVERAGE_TYPES].sort());
  });
});
