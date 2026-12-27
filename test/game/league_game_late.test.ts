/**
 * Your side is your own on the screen (src/game/league_game.ts, docs/decisions/league_checks.md): with the league's
 * end-of-half rules and its check at the line on, every step and look ahead the screen takes is in your team's name,
 * so neither is ever made for your side: your kicks, your timeouts and your staff's calls are what they are with the
 * switches off for you, and the step taken is the step you were shown. The other side still gets both.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Team } from '../../engine/src';
import { COL, PLAY_KINDS, startJob, type GameRun } from '../../src/league';
import { LeagueGame } from '../../src/game/league_game';
import { leagueJobs } from '../league/ingame_measure';
import { checksGame } from '../league/checks_measure';

vi.setConfig({ testTimeout: 600_000 });

describe('a league game on the screen with the end of a half and the checks on', () => {
  const { ctx, jobs } = leagueJobs(true, 2);
  const game = checksGame(true, true, 300);
  const start = (i: number): GameRun => startJob({ ...ctx, game, log: true }, jobs[i]!);

  it('for your team the step shown is the step taken (kicks and timeouts), and it is your own: no early field goal, no forced go, no drill timeout you did not call', () => {
    let yours = 0, kicks = 0, theirEarly = 0;
    for (let i = 0; i < jobs.length; i++) {
      for (const seat of [0, 1] as Team[]) {
        const lg = new LeagueGame(start(i), ['YOU', 'THM'], seat);
        // The same game stepped in the seat's name with nothing else in the override: the league's own answer to "the seat decides for itself".
        const own = start(i);
        const downs = lg.view().config.sport.series.downsPerSeries;
        for (;;) {
          const shown = lg.upcoming(), mine = own.peek({ team: seat });
          expect(JSON.stringify(shown)).toBe(JSON.stringify(mine));
          if (!shown) break;
          const v = lg.view(), off = v.series.drive.offense, before = v.clock.timeouts;
          const taken = lg.step()!;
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
        expect(JSON.stringify(lg.run.finish())).toBe(JSON.stringify(own.finish()));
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
      const a = on.upcoming(), b = off.peek();
      if (!a || !b || JSON.stringify(a) !== JSON.stringify(b)) break;
      same++;
      on.step(); off.step();
    }
    expect(same).toBeGreaterThan(5);
  });
});
