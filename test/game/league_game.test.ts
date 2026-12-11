/**
 * The game screen driven by the league's stepper (src/game/league_game.ts, docs/decisions/one_game_loop.md): a game
 * watched and simmed on the screen is the game `playGame` plays. Driven here as the screen drives it (each step taken,
 * its snap run again tick by tick from what the step wrote, the call at tick 0 and the snap held for tick 1), every
 * snap the screen shows ends as its row says, and the result and play log are `playGame`'s, bit for bit.
 */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type PlayerInput } from '../../engine/src';
import { playJob, startJob, stateCheck, type GameResult, type TimedInput } from '../../src/league';
import { holdForSnap, LeagueGame, watchedInputs, type WatchedSnap } from '../../src/game/league_game';
import { parityGames, type ParityGame } from '../league/stepper_fixtures';

const games = parityGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;

/**
 * A snap as the screen runs it: the call applied at once and handed to the engine at its first tick, then one engine
 * step per tick; the presnap held at tick 1 until the snap is shown (`theirPresnapMs` later on the screen: here after
 * `holdTicks` held frames), a stray press dropped. Returns the final state's check and the inputs handed over.
 */
function runLikeTheScreen(s: WatchedSnap, holdTicks = 40): { check: number; inputs: TimedInput[] } {
  const cfg = s.next.config, call: PlayerInput = { type: 'callPlay', playId: s.playId };
  let curr = applyPresnapInputs(createPlay(cfg, s.next.setup), [call], cfg).state;
  let pending: PlayerInput[] = [call];
  const inputs: TimedInput[] = [];
  let held = 0;
  for (let guard = 0; curr.phase !== 'resolved' && guard < 5000; guard++) {
    // A touch while watching: dropped like any other press.
    pending = watchedInputs([...pending, { type: 'steer', x: 1, y: 0 }]);
    if (holdForSnap(curr, pending.some((i) => i.type === 'snap'))) {
      if (++held < holdTicks) continue;
      pending.push({ type: 'snap' });
    }
    for (const input of pending) inputs.push({ tick: curr.tick, input });
    curr = step(curr, pending, cfg);
    pending = [];
  }
  return { check: stateCheck(curr), inputs };
}

/** Watch a game to the end as the screen does; `simEvery`: Sim drive on every n-th step instead. */
function watch(g: ParityGame, simEvery = 0): { result: GameResult; shown: number; same: number; game: LeagueGame } {
  const lg = new LeagueGame(startJob(g.ctx, g.job), g.job.seed);
  let shown = 0, same = 0;
  for (let i = 0; i < 3000 && !lg.done; i++) {
    if (simEvery && i % simEvery === simEvery - 1) { lg.simDrive(); continue; }
    const r = lg.step();
    if (!r) break;
    for (const s of r.snaps) {
      const local = runLikeTheScreen(s);
      shown++;
      if (local.check === s.check && JSON.stringify(local.inputs) === JSON.stringify(s.inputs)) same++;
    }
  }
  return { result: lg.finish(), shown, same, game: lg };
}

describe('a game watched on the screen is the league\'s game', () => {
  for (const name of ['standard 1', 'standard xfl + house rule', 'adaptive 0', 'adaptive 2']) {
    it(`${name}: every snap the screen shows ends as its row says; the result and log are playGame's`, () => {
      const g = byName(name), w = watch(g);
      expect(w.shown).toBeGreaterThanOrEqual(20);
      expect(w.same).toBe(w.shown);
      expect(JSON.stringify(w.result)).toBe(JSON.stringify(playJob(g.ctx, g.job)));
      // The screen's log has a line for every row the game wrote.
      expect(w.game.state().log.length).toBe(w.result.log!.plays.length);
    });
  }

  it('with Sim drive mixed in, still playGame; rotation and in-game injuries happen as in the sim', () => {
    const g = byName('adaptive injuries + rotation'), w = watch(g, 5), sim = playJob(g.ctx, g.job);
    expect(w.same).toBe(w.shown);
    expect(w.result.injuries.length).toBeGreaterThan(0);
    expect(w.result.injuries).toEqual(sim.injuries);
    expect(JSON.stringify(w.result)).toBe(JSON.stringify(sim));
  });

  it('Sim drive stops when the ball changes hands; the HUD state is the run\'s between steps', () => {
    const g = byName('standard full length'), lg = new LeagueGame(startJob(g.ctx, g.job), g.job.seed);
    const team = lg.view().series.drive.offense;
    const recs = lg.simDrive();
    expect(recs.length).toBeGreaterThan(0);
    const s = lg.state(), v = lg.view();
    expect(s.series.drive.offense === team && !s.over).toBe(false);
    expect(s.series).toBe(v.series);
    expect(s.box).toBe(v.box);
    expect(s.series.score).toEqual(v.score);
  });

  it('the players the screen names are the men in the row', () => {
    const g = byName('adaptive 1'), lg = new LeagueGame(startJob(g.ctx, g.job), g.job.seed);
    let r = lg.step();
    while (r && !r.snaps.length) r = lg.step();
    const s = r!.snaps[0]!;
    expect(Object.keys(s.next.onField).length).toBe(22);
    const ids = new Set(Object.values(s.next.onField).map((p) => p.id));
    expect(ids.size).toBe(22);
  });
});
