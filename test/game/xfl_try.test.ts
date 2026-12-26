import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, runPlay, tryOptions, xflTryCall, type SeriesState } from '../../engine/src';
import { aiTry, chooseTry, DEFAULT_SCREEN, finishPlay, newGame, nextOf, nextPlay, simTheirDrive, theirCall, type GameState } from '../../src/game';
import { playGame } from '../../src/league';
import { generateFranchise } from '../../src/franchise';

const flow = DEFAULT_SCREEN.flow;
const xfl = deepMerge(DEFAULT_GAME_CONFIG, { specialTeams: { tries: { mode: 'xfl' } } });
const cfg = resolveConfig(xfl);

/** Play snaps (the AI calls both sides) until `stop` holds, from `g`. */
function playUntil(g0: GameState, stop: (g: GameState) => boolean, max = 400, base = xfl): GameState {
  let g = g0;
  for (let i = 0; i < max && !g.over && !stop(g); i++) {
    const n = nextPlay(g, base, null, null, [{ qb: { policy: DEFAULT_GAME_CONFIG.qb.policy }, yac: { carrier: { control: DEFAULT_GAME_CONFIG.yac.carrier.control } } }]);
    const id = theirCall(g, base);
    const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], log: false });
    g = finishPlay(g, r.state, id, n.config, { ...flow, drivesPerTeam: 50 }).game;
  }
  return g;
}

describe('XFL try', () => {
  it('the options are 1 from the 2, 2 from the 5 and 3 from the 10', () => {
    expect(tryOptions(cfg).map((o) => [o.points, o.yardsToGoal])).toEqual([[1, 2], [2, 5], [3, 10]]);
  });

  it('a touchdown waits for the try, which the scorer runs from its spot, then the kickoff stands', () => {
    const g = playUntil(newGame(3, xfl), (x) => !!x.try);
    expect(g.try).toBeTruthy();
    const t = g.try!;
    expect(nextOf(g)).toBe(t.team === 0 ? 'yours' : 'theirs');
    const before = [...g.series.score];
    const c = chooseTry(g, cfg, 2);
    expect(c.series.drive).toMatchObject({ offense: t.team, yardsToGoal: 10 });
    const done = playUntil(c, (x) => !x.try);
    expect(done.try).toBeNull();
    const got = done.series.score[t.team] - before[t.team]!;
    expect([0, 3]).toContain(got);
    expect(done.series.drive.offense).toBe(t.team === 0 ? 1 : 0);
    expect(done.log[done.log.length - 1]!.headline).toMatch(got ? /Try good · \+3/ : /Try no good/);
  });

  it('the AI goes for what ties or leads late, else the default', () => {
    const at = (behind: number): SeriesState => ({ score: [0, behind], drive: { offense: 1, down: 1, distance: 10, yardsToGoal: 75, spotX: 26.65, plays: 0 }, plays: 0, last: null });
    expect(xflTryCall(at(0), cfg)).toBe(0);
    expect(xflTryCall(at(1), cfg)).toBe(0);
    expect(xflTryCall(at(2), cfg)).toBe(1);
    expect(xflTryCall(at(3), cfg)).toBe(2);
    expect(xflTryCall(at(9), cfg)).toBe(2);
    expect(xflTryCall(at(9), cfg, { secondsLeft: 3000 } as never)).toBe(0);
  });

  it('Sim drive runs their try too; standard rules never ask for one', () => {
    const g = playUntil(newGame(8, xfl), (x) => x.try?.team === 1);
    if (g.try?.team === 1) expect(simTheirDrive(g, xfl, flow).game.try ?? null).toBeNull();
    const std = playUntil(newGame(3, DEFAULT_GAME_CONFIG), (x) => x.log.some((r) => r.outcome === 'touchdown'), 400, DEFAULT_GAME_CONFIG);
    expect(std.try ?? null).toBeNull();
    expect(aiTry(std, DEFAULT_GAME_CONFIG)).toBe(std);
  });

  it('a league with the rule plays its tries (and the standard league is untouched)', () => {
    const f = generateFranchise(21);
    const [home, away] = f.league.teams.map((t) => t.id);
    let differ = 0;
    for (let s = 1; s <= 4; s++) {
      const a = playGame(f, home!, away!, s), b = playGame(f, home!, away!, s, { engine: { specialTeams: { tries: { mode: 'xfl' } } } });
      if (a.score.join() !== b.score.join()) differ++;
    }
    expect(differ).toBeGreaterThan(0);
    // Eight league games: with every Next gameplay feature on (league games since 2026-12-25) a game takes about twice as
    // long to sim (these eight: 16.9 s against the plain engine's 8.6 s on an idle 4-core machine), past the default 30 s
    // on a busy one. The time is the cost of the features, not of the XFL rule; nothing asserted here changed.
  }, 120_000);
});
