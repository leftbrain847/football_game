/** The kneel and the spike in league games (docs/decisions/kneel_and_spike.md): by the clock's rules, on as shipped. */
import { appendFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { afterPlay, aiWantsTimeout, beforeSnap, callTimeout, createPlay, DEFAULT_GAME_CONFIG, resolveConfig, startClock, startSeries, step, type GameClock, type PlayerInput, type SeriesState } from '../../engine/src';
import { COL, isKickRow, replayPlay, startJob, stateCheck, type GameSimConfig } from '../../src/league';
import { DEFAULT_LATE_CLOCK_PLAYS, DEFAULT_LATE_CONFIG, kneelsToEnd, lateKneel, lateMode, lateSetUpKick, lateView, type LateConfig } from '../../src/league/adapt/late';
import { clockPlaysGame, forkOf, type Fork, type ForkKind } from './clock_plays_measure';
import { isRefused, LeagueGame, TakenInputs } from '../../src/game/league_game';
import { playByPlay } from '../../src/game/pause_menu';
import { leagueJobs, played } from './ingame_measure';

vi.setConfig({ testTimeout: 600_000 });

const cfg = resolveConfig(DEFAULT_GAME_CONFIG), late: LateConfig = DEFAULT_LATE_CONFIG, off: LateConfig = { ...DEFAULT_LATE_CONFIG, clockPlays: { ...DEFAULT_LATE_CLOCK_PLAYS, enabled: false } };
function at(o: { lead?: number; down?: number; ytg?: number; quarter?: number; left: number; running?: boolean; timeouts?: [number, number] }): { series: SeriesState; clock: GameClock } {
  const s0 = startSeries(cfg), series: SeriesState = { ...s0, score: (o.lead ?? 0) >= 0 ? [o.lead ?? 0, 0] : [0, -o.lead!], drive: { ...s0.drive, down: o.down ?? 1, yardsToGoal: o.ytg ?? 60 } };
  return { series, clock: { ...startClock(series, cfg), quarter: o.quarter ?? 4, secondsLeft: o.left, running: o.running ?? true, twoMinuteWarned: o.left <= 120, timeouts: o.timeouts ?? [0, 0] } };
}
const kneels = (g: ReturnType<typeof at>): number | null => kneelsToEnd(g.series, g.clock, cfg);
const kneel = (g: ReturnType<typeof at>, l = late): boolean => { const v = lateView(g.series, g.clock, cfg); return lateKneel(g.series, g.clock, v, lateMode(v, cfg.next.ao), l, cfg); };
const setUp = (g: ReturnType<typeof at>, lastDown = false, l = late): string | null => lateSetUpKick(lateView(g.series, g.clock, cfg), g.clock, lastDown, l, cfg, {});

describe('when a team kneels', () => {
  it('counts the kneels on the engine\'s clock: 38 seconds each between them, the defense\'s timeouts and the two-minute warning against it', () => {
    expect(kneels(at({ left: 30 }))).toBe(1);
    expect(kneels(at({ left: 80 }))).toBe(2);
    expect(kneels(at({ left: 118 }))).toBe(3);
    // Each timeout the defense has takes one of the waits away.
    expect(kneels(at({ left: 84, timeouts: [0, 1] }))).toBe(4);
    expect(kneels(at({ left: 118, timeouts: [0, 2] }))).toBeNull();
    expect(kneels(at({ left: 30, timeouts: [0, 3] }))).toBeNull();
    // Fewer downs, less time; on the last down only a clock that the kneel itself runs out.
    expect(kneels(at({ left: 80, down: 3 }))).toBeNull();
    expect(kneels(at({ left: 30, down: 4 }))).toBeNull();
    expect(kneels(at({ left: 1.5, down: 4 }))).toBe(1);
    // Backed up to its own goal line it would be a safety.
    expect(kneels(at({ left: 30, ytg: 99.2 }))).toBeNull();
  });

  it('once it starts it finishes, whenever the defense spends its timeouts: the computer\'s own rule, or kept to the last', () => {
    // Six downs and a timeout: spent early it costs one wait, kept past the two-minute warning it costs a whole one more.
    const six = resolveConfig(DEFAULT_GAME_CONFIG, {} as never);
    const c6 = { ...six, sport: { ...six.sport, series: { ...six.sport.series, downsPerSeries: 6 } } } as typeof six, C = c6.clockPlays;
    let started = 0;
    for (let left = 100; left <= 200; left += 0.5) for (const spend of ['rule', 'late'] as const) {
      let { series, clock } = at({ lead: 3, left, timeouts: [0, 1] });
      if (kneelsToEnd(series, clock, c6) === null) continue;
      started++;
      for (let n = 0; clock.phase !== 'final'; n++) {
        expect(kneelsToEnd(series, clock, c6), `${left} ${spend}: kneel ${n + 1}`).not.toBeNull();
        const d = series.drive, after: SeriesState = { ...series, plays: series.plays + 1, drive: { ...d, down: d.down + 1, distance: d.distance + 1, yardsToGoal: d.yardsToGoal + 1 } };
        clock = afterPlay(series, after, clock, { playSeconds: C.seconds.kneel, stop: null }, c6);
        if (spend === 'rule' ? aiWantsTimeout(after, clock, 1, c6) : clock.running && clock.secondsLeft < 60) clock = callTimeout(clock, 1, c6);
        ({ series, clock } = beforeSnap(after, clock, Math.min(c6.clock.ai.milkSeconds, clock.playClock - 1), c6));
      }
    }
    expect(started).toBeGreaterThan(100);
  });

  it('only ahead, only when it wins the game, and never with the switch off', () => {
    expect(kneel(at({ lead: 1, left: 100 }))).toBe(true);
    expect(kneel(at({ lead: 0, left: 30 }))).toBe(false);
    expect(kneel(at({ lead: -3, left: 30 }))).toBe(false);
    expect(kneel(at({ lead: 21, left: 200 }))).toBe(false);
    expect(kneel(at({ lead: 1, left: 100 }), off)).toBe(false);
  });

  it('before halftime: backed up, when one kneel ends the half; never in a drill', () => {
    expect(kneel(at({ quarter: 2, left: 30, ytg: 85 }))).toBe(true);
    expect(kneel(at({ quarter: 2, left: 80, ytg: 85 }))).toBe(false);
    expect(kneel(at({ quarter: 2, left: 30, ytg: 85, timeouts: [0, 1] }))).toBe(false);
    expect(kneel(at({ quarter: 2, left: 30, ytg: 60 }))).toBe(false);
    // One quarter is the whole game: level, there is still a game to win.
    const one = resolveConfig(DEFAULT_GAME_CONFIG, { clock: { quarters: 1 } } as never), g = at({ quarter: 1, left: 30, ytg: 85 }), v = lateView(g.series, g.clock, one);
    expect(lateKneel(g.series, g.clock, v, lateMode(v, one.next.ao), late, one)).toBe(false);
  });
});

describe('when a team spikes it', () => {
  it('out of timeouts, in range, the clock running, no time for a play and another snap: the spike, then the kick', () => {
    expect(setUp(at({ lead: -3, left: 14, ytg: 20 }))).toBe('spike');
    // Stopped by the spike: the kick.
    expect(setUp(at({ lead: -3, left: 13, ytg: 20, running: false }))).toBe('kick');
    // No down or no seconds to spend on a spike: the kick at once.
    expect(setUp(at({ lead: -3, left: 14, ytg: 20 }), true)).toBe('kick');
    expect(setUp(at({ lead: -3, left: 2, ytg: 20 }))).toBe('kick');
  });

  it('not with a timeout, time for a play, too long a kick, a score three points don\'t help, or the switch off', () => {
    expect(setUp(at({ lead: -3, left: 14, ytg: 20, timeouts: [1, 0] }))).toBeNull();
    expect(setUp(at({ lead: -3, left: 30, ytg: 20 }))).toBeNull();
    expect(setUp(at({ lead: -3, left: 14, ytg: 60 }))).toBeNull();
    expect(setUp(at({ lead: -7, left: 14, ytg: 20 }))).toBeNull();
    expect(setUp(at({ lead: 3, left: 14, ytg: 20 }))).toBeNull();
    expect(setUp(at({ lead: -7, left: 14, ytg: 20, quarter: 2 }))).toBe('spike');
    expect(setUp(at({ lead: -3, left: 14, ytg: 20 }), false, off)).toBeNull();
  });
});

describe('in league games', () => {
  const { ctx, jobs } = leagueJobs(true, 3), std = leagueJobs(false, 2);
  const game = (g: GameSimConfig, w: typeof ctx, j: (typeof jobs)[number]) => startJob({ ...w, game: g, log: true }, j);

  it('on as shipped; off is the game before, bit for bit (as is a game logged before it, which says neither)', () => {
    expect(DEFAULT_LATE_CONFIG.clockPlays?.enabled).toBe(true);
    const g = clockPlaysGame(false), { clockPlays: _, ...before } = g.late!;
    const text = (x: GameSimConfig): string => { const r = played(game(x, ctx, jobs[0]!)).result; r.log!.games[0]!.late = before; return JSON.stringify(r); };
    expect(text(g)).toBe(text({ ...g, late: before }));
  });

  it('a team that starts kneeling with the lead keeps the ball and wins; the plays are in the box and the log, on no film, and every row replays', () => {
    const n = { kneel: 0, spike: 0, logged: 0 };
    let kicked = 0;
    for (const [w, js] of [[ctx, jobs], [std.ctx, std.jobs]] as const) for (const j of js) {
      const run = game(clockPlaysGame(true), w, j);
      let winner: 0 | 1 | null = null, spiker: 0 | 1 | null = null;
      for (;;) {
        const p = run.peek();
        const cp = p?.kind === 'snap' && (p.snap.playId === 'kneel' || p.snap.playId === 'spike') ? p.snap.playId : null;
        const off = p && p.kind !== 'over' ? p.series.drive.offense : null;
        // The step after a spike is the kick it was for, by the same team.
        if (spiker !== null) { expect(p).toMatchObject({ kind: 'kick', call: 'fieldGoal', team: spiker }); kicked++; }
        spiker = cp === 'spike' ? off : null;
        if (winner !== null && off !== null) { expect(off).toBe(winner); expect(cp).toBe('kneel'); }
        if (cp === 'kneel' && p!.clock.quarter > 2) winner = off;
        if (cp) n[cp]++;
        const done = run.step().done;
        if (cp) expect(run.view().snap).toMatchObject({ playId: cp, clockPlay: cp, program: null });
        if (done) break;
      }
      const r = run.finish(), wh = r.log!;
      if (winner !== null) expect(r.winner).toBe(winner === 0 ? r.home : r.away);
      wh.plays.forEach((row, i) => {
        if (isKickRow(row)) return;
        const prog = wh.programs[row[COL.program]!]!, cp = prog.kind === 'engine' && (prog.id === 'kneel' || prog.id === 'spike');
        if (!cp) return;
        n.logged++;
        expect(stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(row[COL.check]);
        expect(row[COL.yards]).toBe(prog.id === 'kneel' ? -100 : 0);
      });
      expect(Object.keys(r.tape.plays).filter((k) => /kneel|spike/.test(k))).toEqual([]);
      const sum = (o: Record<string, readonly number[]>): number => Object.values(o).reduce((a, l) => a + l[0]!, 0), picks = run.view().clockPicks!;
      expect(sum(r.tape.plays)).toBe(sum(r.tape.defense) - picks[0] - picks[1]);
    }
    expect(n.kneel).toBeGreaterThan(0);
    expect(n.logged).toBe(n.kneel + n.spike);
    expect(n.spike).toBeGreaterThan(0);
    expect(kicked).toBe(n.spike);
  });

  it('a person\'s own kneel and spike: his snap, whatever the switch, used up as his call', () => {
    const run = game(clockPlaysGame(false), ctx, jobs[0]!), me = run.peek()!.series.drive.offense;
    const before = run.peek()!.series.drive;
    expect(run.step({ team: me, clockPlay: 'kneel' }).override).toEqual({ applied: ['clockPlay'], ignored: [] });
    expect(run.view().series.drive).toMatchObject({ offense: me, down: 2, yardsToGoal: before.yardsToGoal + 1 });
    expect(run.step({ team: me, clockPlay: 'spike' }).override!.applied).toEqual(['clockPlay']);
    expect(run.view().series.drive).toMatchObject({ offense: me, down: 3, yardsToGoal: before.yardsToGoal + 1 });
    expect(run.view().clock.running).toBe(false);
    // Not his ball: nothing to kneel with.
    const other = run.view().series.drive.offense === 0 ? 1 : 0;
    expect(run.step({ team: other, clockPlay: 'kneel' }).override!.ignored).toEqual(['clockPlay']);
    expect(() => run.step({ team: me, clockPlay: 'punt' as never })).toThrow('clockPlay');
  });

  it('across from a person they kneel too: the snap he defends is the one the league takes, and the words say so', () => {
    let faced = 0;
    for (const j of jobs) {
      const probe = game(clockPlaysGame(true), ctx, j);
      let seat: 0 | 1 | null = null;
      for (;;) { const p = probe.peek(); if (p?.kind === 'snap' && p.snap.playId === 'kneel') seat = p.snap.offense === 0 ? 1 : 0; if (seat !== null || probe.step().done) break; }
      if (seat === null) continue;
      const lg = new LeagueGame(game(clockPlaysGame(true), ctx, j), ['YOU', 'THM'], seat);
      while (!lg.done) {
        const p = lg.upcoming();
        if (p?.kind !== 'snap' || p.snap.playId !== 'kneel' || p.snap.offense === seat) { lg.step(); continue; }
        // His call and his man change nothing: it is still the kneel.
        const l = lg.lineUp({ defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 1 } });
        if (!l || isRefused(l) || !('ov' in l)) throw new Error('no snap');
        expect(l.snap.playId).toBe('kneel');
        const taken = new TakenInputs();
        let s = createPlay(l.snap.config, l.snap.setup);
        for (let i = 0; s.phase !== 'resolved' && i < 500; i++) {
          const inputs: PlayerInput[] = i === 0 ? [{ type: 'callPlay', playId: 'kneel' }] : i === 1 ? [{ type: 'snap' }] : [{ type: 'controlDefender', defenderId: 'd0' }, { type: 'defAction' }];
          taken.add(s.tick, inputs);
          s = step(s, inputs, l.snap.config);
        }
        const r = lg.playYours(l, taken.all, s);
        if (isRefused(r)) throw new Error(r.refused);
        expect(r.matched).toBe(true);
        expect(r.records[0]).toMatchObject({ playId: 'kneel', headline: 'Takes a knee', detail: 'Loss of 1' });
        expect(playByPlay(lg.view().log, ['YOU', 'THM'])[0]!.text).toBe('Kneel · Loss of 1');
        faced++;
      }
      if (faced) break;
    }
    expect(faced).toBeGreaterThan(0);
  });

  it('a spike in the play-by-play is an incomplete pass, and the passer\'s attempt', () => {
    const run = game(clockPlaysGame(false), ctx, jobs[0]!), me = run.peek()!.series.drive.offense;
    run.step({ team: me, clockPlay: 'spike' });
    expect(playByPlay(run.view().log, ['HOM', 'AWY'])[0]!.text).toBe('Spike · Incomplete, clock stopped');
    expect(Object.values(run.view().box.lines).reduce((n, l) => n + (l.pa ?? 0), 0)).toBe(1);
  });

  it('a house rule that would make something of either: no team kneels or spikes into it', () => {
    const g = clockPlaysGame(true), all = leagueJobs(true, 6).jobs;
    const count = (rule: object | null, js: typeof jobs): { kneel: number; spike: number } => {
      const n = { kneel: 0, spike: 0 }, rules = rule ? { customRules: { list: [rule] } } : {};
      for (const j of js) {
        const run = game({ ...g, engine: { ...g.engine, ...rules } as never }, ctx, j);
        for (;;) { const p = run.peek(); if (p?.kind === 'snap' && (p.snap.playId === 'kneel' || p.snap.playId === 'spike')) n[p.snap.playId]++; if (run.step().done) break; }
      }
      return n;
    };
    const plain = count(null, all);
    expect(plain.kneel).toBeGreaterThan(0);
    expect(plain.spike).toBeGreaterThan(0);
    expect(count({ name: 'Backwards is a turnover', when: [{ id: 'run' }, { id: 'lossOfYards' }], then: { id: 'turnover' } }, all).kneel).toBe(0);
    expect(count({ name: 'On the ground is a turnover', when: [{ id: 'groundBall' }], then: { id: 'turnover' } }, all).spike).toBe(0);
  });
});

describe.runIf(process.env.LONG)('measured', () => {
  const say = (...x: unknown[]): void => appendFileSync(process.env.OUT ?? 'clock_plays.txt', `${x.join(' ')}\n`);
  it('what the fork was worth', { timeout: 7_200_000 }, () => {
    for (const adaptive of [true, false]) {
      const { ctx, jobs } = leagueJobs(adaptive, Number(process.env.ROUNDS ?? 60)), by: Partial<Record<ForkKind, Fork[]>> = {};
      let n = 0;
      for (const j of jobs) { const f = forkOf(ctx, j); n++; if (f) (by[f.kind] ??= []).push(f); }
      say(adaptive ? 'adaptive' : 'standard', n, 'games');
      for (const [k, fs] of Object.entries(by)) {
        const d = fs.map((f) => f.on - f.off), mean = d.reduce((a, x) => a + x, 0) / d.length, sd = Math.sqrt(d.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, d.length - 1));
        const avg = (g: (f: Fork) => number): string => (fs.reduce((a, f) => a + g(f), 0) / fs.length).toFixed(3);
        say(k, fs.length, 'points on', avg((f) => f.on), 'off', avg((f) => f.off), 'gain', mean.toFixed(3), '+/-', (sd / Math.sqrt(d.length)).toFixed(3), 'won on', avg((f) => f.wonOn), 'off', avg((f) => f.wonOff));
      }
    }
  });
});
