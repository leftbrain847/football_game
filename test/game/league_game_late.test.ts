/**
 * Your side on the screen with the league's end-of-half rules and its check at the line on (src/game/league_game.ts,
 * docs/decisions/league_checks.md). A snap or kick you are lined up to play is in your team's name: neither is made
 * for your side, your kicks, your timeouts and your staff's calls are what they are with the switches off for you,
 * and the step taken is the step you were shown. A step you watch or sim is your staff's: your side gets both, as the
 * other side does, the game is the simmed game bit for bit, and a timeout or hurry-up you pressed still wins.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Team } from '../../engine/src';
import { COL, isKickRow, kickCheck, PLAY_KINDS, playJob, recomputeKick, replayPlay, startJob, stateCheck, type GameResult, type GameRun, type Warehouse } from '../../src/league';
import { isRefused, LeagueGame } from '../../src/game/league_game';
import { leagueJobs } from '../league/ingame_measure';
import { checksGame } from '../league/checks_measure';

vi.setConfig({ testTimeout: 600_000 });

describe('a league game on the screen with the end of a half and the checks on', () => {
  // Three rounds of the week (12 games; two rounds until the one expected-points table went on, 2026-12-27,
  // docs/decisions/switch_on_3.md): the field goal before fourth down by the seat's own staff is rare, and on the
  // league's table the first eight games have none from either seat; the next four have two (games 9 and 10).
  const { ctx, jobs } = leagueJobs(true, 3);
  const game = checksGame(true, true, 300);
  const start = (i: number): GameRun => startJob({ ...ctx, game, log: true }, jobs[i]!);
  // Each is played once for the whole file and only read: the simmed game of a job, and the game stepped in a seat's name
  // (the first test builds those as it checks them; the run-share count below reads them again).
  const sims = new Map<number, GameResult>(), named = new Map<string, GameResult>();
  const simOf = (i: number): GameResult => sims.get(i) ?? sims.set(i, playJob({ ...ctx, game, log: true }, jobs[i]!)).get(i)!;
  function inName(i: number, seat: Team): GameResult {
    let r = named.get(`${i} ${seat}`);
    if (!r) {
      const own = start(i);
      while (!own.step({ team: seat }).done);
      named.set(`${i} ${seat}`, (r = own.finish()));
    }
    return r;
  }

  it('lined up in your name, the step shown is the step taken (kicks and timeouts), and it is your own: no early field goal, no forced go, no drill timeout you did not call', () => {
    let yours = 0, kicks = 0, theirEarly = 0;
    for (let i = 0; i < jobs.length; i++) {
      for (const seat of [0, 1] as Team[]) {
        const lg = new LeagueGame(start(i), ['YOU', 'THM'], seat);
        // The same game stepped in the seat's name with nothing else in the override: the league's own answer to "the seat decides for itself".
        const own = start(i);
        const downs = lg.view().config.sport.series.downsPerSeries;
        for (;;) {
          const shown = lg.upcoming(true), mine = own.peek({ team: seat });
          expect(JSON.stringify(shown)).toBe(JSON.stringify(mine));
          if (!shown) break;
          const v = lg.view(), off = v.series.drive.offense, before = v.clock.timeouts;
          const taken = lg.step(shown)!;
          own.step({ team: seat });
          if (shown.kind === 'over') { expect(taken.step.done).toBe(true); break; }
          const after = lg.view();
          // What was shown is what happened: the step, and the timeouts in its gap.
          expect(taken.step.n).toBe(shown.n);
          if (shown.clock.quarter === v.clock.quarter) for (const t of [0, 1] as Team[]) expect(before[t] - shown.timeouts.filter((x) => x === t).length).toBe(shown.clock.timeouts[t]);
          if (shown.kind === 'kick') expect(taken.step.rows.map((r) => PLAY_KINDS[after.log!.plays[r]![COL.kind]!])).toContain(shown.call);
          if (off === seat) {
            yours++;
            if (shown.kind === 'kick') { kicks++; expect(shown.series.drive.down).toBe(downs); }
          } else if (shown.kind === 'kick' && shown.call === 'fieldGoal' && shown.series.drive.down < downs) theirEarly++;
          if (taken.step.done) break;
        }
        const mine = own.finish();
        expect(JSON.stringify(lg.run.finish())).toBe(JSON.stringify(mine));
        named.set(`${i} ${seat}`, mine);
        // Nothing of the clock's or the line's was done for the seat.
        expect(lg.view().clockPicks![seat]).toBe(0);
        expect(lg.view().checks![seat]).toEqual([0, 0]);
      }
    }
    expect(yours).toBeGreaterThan(100);
    expect(kicks).toBeGreaterThan(0);
    // The other side is the league's AI staff: the clock's field goal is still its.
    expect(theirEarly).toBeGreaterThan(0);
  });

  it('your side plays as it does with both switches off for it: the seat\'s calls in a game with them on are its calls with them off, until the other side first uses one', () => {
    const on = new LeagueGame(start(0), ['YOU', 'THM'], 0), off = startJob({ ...ctx, game: checksGame(false, false, 300), log: true }, jobs[0]!);
    let same = 0;
    for (let n = 0; n < 400; n++) {
      const a = on.upcoming(true), b = off.peek();
      if (!a || !b || JSON.stringify(a) !== JSON.stringify(b)) break;
      same++;
      on.step(a); off.step();
    }
    expect(same).toBeGreaterThan(5);
  });

  /** Every row of a log replays to the check it was logged with. */
  const replays = (wh: Warehouse): void => {
    for (let i = 0; i < wh.plays.length; i++) {
      const k = isKickRow(wh.plays[i]!) ? recomputeKick(wh, i) : null;
      expect(k ? kickCheck(k.kick, k.after) : stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
    }
  };

  it('watched from your seat, your side is your staff\'s: every step shown and taken is the simmed game\'s, bit for bit, so your team gets the clock\'s field goal, its plays and the check at the line as the other team does', () => {
    let early = 0, picks = 0, looked = 0, lateRuns = 0, lateSnaps = 0;
    for (let i = 0; i < jobs.length; i++) {
      const sim = simOf(i);
      for (const seat of [0, 1] as Team[]) {
        const lg = new LeagueGame(start(i), ['YOU', 'THM'], seat), plain = start(i);
        const downs = lg.view().config.sport.series.downsPerSeries;
        for (;;) {
          const shown = lg.upcoming();
          expect(JSON.stringify(shown)).toBe(JSON.stringify(plain.peek()));
          if (!shown) break;
          const off = lg.view().series.drive.offense, taken = lg.step()!;
          plain.step();
          expect(taken.step.n).toBe(shown.n);
          if (off === seat && shown.kind === 'kick' && shown.call === 'fieldGoal' && shown.series.drive.down < downs) early++;
          if (taken.step.done) break;
        }
        const r = lg.finish();
        expect(JSON.stringify(r)).toBe(JSON.stringify(sim));
        picks += lg.view().clockPicks![seat];
        looked += lg.view().checks![seat][0];
        // Ahead in the last four minutes, the seat's offense runs the ball as any team's staff would (counted below).
        for (const row of r.log!.plays) {
          if (isKickRow(row) || PLAY_KINDS[row[COL.kind]!] !== 'scrimmage' || row[COL.offense] !== seat || row[COL.quarter] !== 4 || row[COL.clock]! / 10 > 240 || row[COL.scoreOff]! <= row[COL.scoreDef]!) continue;
          lateSnaps++;
          if (replayPlay(r.log!, r.log!.plays.indexOf(row)).state.call.type === 'run') lateRuns++;
        }
      }
      replays(sim.log!);
    }
    // The seat's own team: the clock's forced plays, looks at the line, and the field goal before fourth down.
    expect(picks).toBeGreaterThan(0);
    expect(looked).toBeGreaterThan(0);
    expect(early).toBeGreaterThan(0);
    expect(lateSnaps).toBeGreaterThan(0);
    // It runs to burn the clock while it sits on a lead, as any AI offense does: more than in its own name, where the mix is
    // the caller's usual one (measured 2026-12-27 on these 8 games from both seats: 18 runs in 39 snaps against about one in ten).
    expect(lateRuns / lateSnaps).toBeGreaterThan(nameRunShare());
  });

  /** The same games stepped in each seat's name (as a person lined up would): the seat's run share ahead in the last four minutes. */
  function nameRunShare(): number {
    let runs = 0, snaps = 0;
    for (let i = 0; i < jobs.length; i++) for (const seat of [0, 1] as Team[]) {
      const wh = inName(i, seat).log!;
      wh.plays.forEach((row, k) => {
        if (isKickRow(row) || PLAY_KINDS[row[COL.kind]!] !== 'scrimmage' || row[COL.offense] !== seat || row[COL.quarter] !== 4 || row[COL.clock]! / 10 > 240 || row[COL.scoreOff]! <= row[COL.scoreDef]!) return;
        snaps++;
        if (replayPlay(wh, k).state.call.type === 'run') runs++;
      });
    }
    expect(snaps).toBeGreaterThan(0);
    return runs / snaps;
  }

  it('simmed drive by drive from your seat (Sim), the game is the simmed game too', () => {
    for (const seat of [0, 1] as Team[]) {
      const lg = new LeagueGame(start(0), ['YOU', 'THM'], seat);
      for (let n = 0; n < 400 && !lg.done; n++) lg.sim();
      expect(lg.done).toBe(true);
      expect(JSON.stringify(lg.finish())).toBe(JSON.stringify(simOf(0)));
    }
  });

  it('a timeout you pressed is still yours in a step you watch: it is called, the rest is your staff\'s, and the game\'s rows replay', () => {
    let pressed = 0, last = -33;
    const lg = new LeagueGame(start(0), ['YOU', 'THM'], 0), plain = start(0);
    for (let n = 0; n < 2000 && !lg.done; n++) {
      const v = lg.view(), mine = v.series.drive.offense === 0;
      // At most once a quarter's worth of snaps, on your ball with the clock running and a timeout left: press it, then watch.
      const press = mine && v.clock.running && v.clock.timeouts[0] > 0 && n - last >= 40;
      if (press) { last = n; lg.callTimeout(); }
      const ov = { team: 0 as Team, staff: true as const, ...(press ? { timeout: true } : {}) };
      const shown = lg.upcoming();
      expect(JSON.stringify(shown)).toBe(JSON.stringify(plain.peek(ov)));
      if (press && shown) { pressed++; expect(shown.timeouts).toContain(0); }
      lg.step();
      plain.step(ov);
    }
    expect(JSON.stringify(lg.finish())).toBe(JSON.stringify(plain.finish()));
    replays(lg.finish().log!);
    expect(pressed).toBeGreaterThan(0);
  });

  it('a snap you line up to play is untouched: its override is in your name, and it is the snap the league lines up with nothing done for your side', () => {
    // Fixture games, from game 5 on, until your offense has had more than 40 snaps (how many one game has moves with the engine).
    let snaps = 0;
    for (let at = 5; at >= 0 && snaps <= 40; at--) {
      const lg = new LeagueGame(start(at), ['YOU', 'THM'], 0), own = start(at);
      for (let n = 0; n < 2000 && !lg.done; n++) {
        const l = lg.lineUp({});
        if (l && !isRefused(l) && 'ov' in l) {
          expect(l.ov.staff).toBeUndefined();
          expect(JSON.stringify(l.peeked)).toBe(JSON.stringify(own.peek(l.ov)));
          if (l.snap.offense === 0) snaps++;
        }
        // The step itself in your name, as a kick or the game's end lined up is taken.
        const shown = lg.upcoming(true);
        lg.step(shown);
        own.step({ team: 0 });
      }
      expect(lg.view().clockPicks![0]).toBe(0);
      expect(lg.view().checks![0]).toEqual([0, 0]);
    }
    expect(snaps).toBeGreaterThan(40);
  });
});
