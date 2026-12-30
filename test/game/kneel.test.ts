/** Your kneel: when the picker offers it and what its card says (src/game/kneel.ts), then the screen run headless in both loops. */
import { describe, expect, it } from 'vitest';
import { hooks, key, rec, start, stop, wait } from './tap_screen_harness';
import { DEFAULT_KNEEL as K, kneelOffer, newGame, resultTone, type GameState } from '../../src/game';
import { DEFAULT_GAME_CONFIG, resolveConfig, startClock, type PlayerInput, type PlayState } from '../../engine/src';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, replayPlay, startJob, stateCheck } from '../../src/league';
import { smallFranchise } from '../league/fixtures';

const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
function late(o: { quarter?: number; left: number; you?: number; them?: number; down?: number; ytg?: number; theirTimeouts?: number; offense?: 0 | 1 }): GameState {
  const g = newGame(3, DEFAULT_GAME_CONFIG), clock = { ...startClock(g.series, cfg), quarter: o.quarter ?? 4, secondsLeft: o.left, running: false, twoMinuteWarned: o.left <= 120, timeouts: [0, o.theirTimeouts ?? 0] as [number, number] };
  return { ...g, clock, series: { ...g.series, score: [o.you ?? 7, o.them ?? 3], drive: { ...g.series.drive, offense: o.offense ?? 0, down: o.down ?? 1, yardsToGoal: o.ytg ?? 60 } } };
}
const note = (g: GameState): string | null => kneelOffer(g, cfg)?.note ?? null;

describe('when it is offered, and what it says', () => {
  it('ahead late: how many win it, whatever timeouts they have', () => {
    expect(note(late({ left: 1.5 }))).toBe(K.words.wins(1));
    expect(note(late({ left: 30 }))).toBe(K.words.wins(1));
    expect(note(late({ left: 100 }))).toBe(K.words.wins(3));
    expect(note(late({ left: 100, theirTimeouts: 3 }))).toBe(K.words.costs);
    expect(note(late({ left: 200, down: 4 }))).toBe(K.words.lastDown);
  });
  it('before halftime whatever the score', () => {
    expect(note(late({ quarter: 2, left: 30, you: 0, them: 14 }))).toBe(K.words.half(1));
    expect(note(late({ quarter: 2, left: 300, you: 0, them: 14 }))).toBeNull();
  });
  it('not behind or level late, early, on their ball, with no clock, or from your own goal line', () => {
    expect(note(late({ left: 30, you: 3 }))).toBeNull();
    expect(note(late({ left: 300 }))).toBeNull();
    expect(note(late({ left: 30, offense: 1 }))).toBeNull();
    expect(note(late({ left: 30, ytg: 99.3 }))).toBeNull();
    expect(note({ ...late({ left: 30 }), clock: null })).toBeNull();
  });
  it('a kneel is nobody\'s stop; giving the ball away on one still is', () => {
    expect(resultTone({ offense: 0, outcome: 'continue', yards: -1, playId: 'kneel' })).toBe('plain');
    expect(resultTone({ offense: 0, outcome: 'turnoverOnDowns', yards: -1, playId: 'kneel' })).toBe('bad');
  });
});

type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string } };
const h = () => hooks as unknown as H;
describe('the screen', () => {
  it('a league game: called from your runs, hiked, one row of the log, and it replays', async () => {
    const franchise = smallFranchise(11), [a, b] = franchise.league.teams, run = startJob({ franchise, game: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true }, { home: a!.id, away: b!.id, seed: 5, injuries: [] });
    const v = () => run.view();
    // Your ball with the first half nearly gone: the kneel is on offer whatever the score.
    for (let i = 0; i < 400 && !(v().clock.quarter === 2 && v().clock.secondsLeft < 110 && v().series.drive.offense === 0 && v().series.drive.down < 4); i++) run.step();
    expect(v().clock.quarter).toBe(2);
    await start({ run });
    expect(h().stage().kind).toBe('call');
    const n = v().log!.plays.length, before = v().series.drive;
    (hooks as unknown as { kneel: () => void }).kneel();
    expect([h().stage().kind, h().play().playId, h().play().call.type]).toEqual(['presnap', 'kneel', 'run']);
    expect(rec.hints).toContain(K.words.hike);
    rec.sent.length = 0;
    key(' ');
    await wait(1600);
    expect((rec.sent as PlayerInput[]).map((i) => i.type)).toEqual(['callPlay', 'snap']);
    expect(h().play().result).toMatchObject({ reason: 'kneel', outcome: 'run' });
    const row = v().log!.plays[n]!;
    expect([v().log!.plays.length, row[COL.yards]]).toEqual([n + 1, -100]);
    if (v().series.drive.offense === 0 && v().clock.quarter === 2) expect(v().series.drive).toMatchObject({ down: before.down + 1 });
    expect(row[COL.check]).toBe(stateCheck(h().play()));
    expect(stateCheck(replayPlay(v().log!, n).state)).toBe(row[COL.check]);
    stop();
  });
  it('a quick game: the same, a yard lost and a down used', async () => {
    await start({ clocked: true, seed: 2 });
    const { down, yardsToGoal } = h().game().series.drive;
    (hooks as unknown as { kneel: () => void }).kneel();
    key(' ');
    await wait(1600);
    expect(h().play().result).toMatchObject({ reason: 'kneel' });
    expect(h().game().series.drive).toMatchObject({ offense: 0, down: down + 1, yardsToGoal: yardsToGoal + 1 });
    expect(rec.banners[rec.banners.length - 1]).toEqual(['Takes a knee', 'Loss of 1', 'plain']);
  });
});
