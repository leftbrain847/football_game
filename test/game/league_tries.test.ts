/**
 * A league game on the screen plays the league's tries (`runGame`'s `leagueRules`, `GameState.kickTries`): under the
 * standard rules the scorer kicks the extra point or goes for two, as the league's simmed games do; quick play's
 * standard ("None") stays a touchdown of six. Exhibition and season games read one layer (`leagueLayerOf`).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, runPlay } from '../../engine/src';
import { aiTry, chooseTry, DEFAULT_SCREEN, finishPlay, kickTry, newGame, nextOf, nextPlay, simTheirDrive, theirCall, tryChoices, type GameState } from '../../src/game';
import { LiveLog } from '../../src/game/live_log';
import { beforeEv } from '../../engine/test/before_ev';

const flow = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 50 };
const base = DEFAULT_GAME_CONFIG, cfg = resolveConfig(base);

function playUntil(g0: GameState, stop: (g: GameState) => boolean, max = 400): GameState {
  let g = g0;
  for (let i = 0; i < max && !g.over && !stop(g); i++) {
    const n = nextPlay(g, base, null, null, [{ qb: { policy: base.qb.policy }, yac: { carrier: { control: base.yac.carrier.control } } }]);
    const id = theirCall(g, base);
    const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], log: false });
    g = finishPlay(g, r.state, id, n.config, flow).game;
  }
  return g;
}

describe('tries in a league game on the screen', () => {
  it('the options are the extra point (kicked) and two from the 2', () => {
    expect(tryChoices(cfg)).toEqual([{ points: 1, yardsToGoal: 33, kick: true }, { points: 2, yardsToGoal: 2 }]);
  });

  it('a touchdown waits for the try; the extra point is kicked with no snap, then the kickoff stands', () => {
    const g = playUntil(newGame(3, base, true, true), (x) => !!x.try);
    const t = g.try!;
    expect(t).toBeTruthy();
    expect(nextOf(g)).toBe(t.team === 0 ? 'yours' : 'theirs');
    const picked = chooseTry(g, cfg, 0);
    expect(picked.series).toBe(g.series);
    const log = new LiveLog({ seed: 3, home: 'H', away: 'A', engine: [] });
    const k = kickTry(picked, base, flow, null, log)!;
    expect(k.game.try).toBeNull();
    expect(k.game.series.score[t.team] - g.series.score[t.team]!).toBe(k.record.headline === 'Extra point good' ? 1 : 0);
    expect(k.game.series.drive.offense).toBe(t.team === 0 ? 1 : 0);
    expect(k.game.clock!.secondsLeft).toBe(g.clock!.secondsLeft);
    expect(log.wh.plays.length).toBe(1);
    // Two is a snap from the 2, as the XFL try's.
    expect(chooseTry(g, cfg, 1).series.drive).toMatchObject({ offense: t.team, yardsToGoal: 2 });
    expect(kickTry(chooseTry(g, cfg, 1), base, flow)).toBeNull();
  });

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('the AI kicks unless the trailing-by list says two; Sim drive kicks it too', () => beforeEv(() => {
    const g = playUntil(newGame(8, base, true, true), (x) => x.try?.team === 1);
    expect(aiTry(g, base).try!.option!.kick).toBe(true);
    expect(simTheirDrive(g, base, flow).game.try ?? null).toBeNull();
  }));

  it('without kickTries (quick play\'s "None") a touchdown is six with no try', () => {
    const g = playUntil(newGame(3, base, true), (x) => x.log.some((r) => r.outcome === 'touchdown'));
    expect(g.try ?? null).toBeNull();
  });

  it('Exhibition and season games play the league\'s rules, never the device\'s', () => {
    for (const f of ['src/client/franchise/hub.ts', 'src/client/franchise/season.ts']) {
      const src = readFileSync(f, 'utf8');
      // The league's run (src/client/franchise/league_run.ts: `startJob` on the sim's context, the league's rules
      // merged by `startYear`): its config is the game's (behaviour: test/franchise/league_run.test.ts).
      expect(src).toMatch(/seasonGame\(state, job, me\)|exhibitionRun\(state, team\.id, t\.id,/);
      expect(src).toContain('leagueRules: true');
    }
    // An away game (the screen's own loop) takes the league's config from `seasonGame` (its rules and clock: behaviour
    // in test/franchise/league_run.test.ts).
    expect(readFileSync('src/client/franchise/season.ts', 'utf8')).toContain('{ seed: sg.seed, base: sg.base }');
  });
});
