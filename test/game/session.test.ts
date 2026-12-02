import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, runPlay, type PlayResult, type PlayState } from '../../engine/src';
import { DEFAULT_SCREEN, describePlay, finishPlay, newGame, nextOf, nextPlay, playSeed, simTheirDrive, theirCall } from '../../src/game';

const base = deepMerge(DEFAULT_GAME_CONFIG, {});
const flow = DEFAULT_SCREEN.flow;

/** Play your snap with the AI as your QB (so the test needs no thumbs). */
function yourSnap(g: ReturnType<typeof newGame>, playId: string): PlayState {
  const n = nextPlay(g, base);
  const auto = { ...n.config, qb: { ...n.config.qb, policy: 'heuristic' } } as typeof n.config;
  return runPlay({ config: auto, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
}

describe('a game', () => {
  it('starts with your ball, first and ten at your 25, your first possession', () => {
    const g = newGame(11, base);
    expect(g.series.drive).toMatchObject({ offense: 0, down: 1, distance: 10, yardsToGoal: 75 });
    expect(g.drives).toEqual([1, 0]);
    expect(nextOf(g)).toBe('yours');
  });

  it('your snaps: you throw and steer; the defense is the AI coordinator', () => {
    const n = nextPlay(newGame(11, base), base);
    expect(n.offense).toBe(0);
    expect(n.config.qb.policy).toBe('player');
    expect(n.config.yac.carrier.control).toBe('player');
    expect(['base43', 'nickel', 'dime']).toContain(n.config.formation.defensePackageId);
    expect(createPlay(n.config, n.setup).disks).toHaveLength(22);
  });

  it('seeded: the same game gives the same plays and calls', () => {
    const a = newGame(5, base);
    expect(playSeed(a)).toBe(playSeed(newGame(5, base)));
    expect(playSeed(a)).not.toBe(playSeed(newGame(6, base)));
    expect(theirCall(a, base)).toBe(theirCall(newGame(5, base), base));
  });

  it('finishing a play moves the chains and logs it in words', () => {
    let g = newGame(11, base);
    const s = yourSnap(g, 'insideZone');
    const n = nextPlay(g, base);
    const r = finishPlay(g, s, 'insideZone', n.config, flow);
    g = r.game;
    expect(g.series.plays).toBe(1);
    expect(g.log).toHaveLength(1);
    expect(r.record.playId).toBe('insideZone');
    expect(r.record.headline.length).toBeGreaterThan(0);
  });

  it('their ball: a drive simmed to its end hands it back (or ends the game); possessions count', () => {
    let g = newGame(21, base);
    g = { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 } }, drives: [1, 1] };
    expect(nextOf(g)).toBe('theirs');
    expect(nextPlay(g, base).config.qb.policy).toBe('heuristic');
    const r = simTheirDrive(g, base, flow);
    expect(r.records.length).toBeGreaterThan(0);
    expect(r.records.every((p) => p.offense === 1)).toBe(true);
    expect(r.game.series.drive.offense).toBe(0);
    expect(r.game.drives).toEqual([2, 1]);
  });

  it('the game ends after each side has had its possessions', () => {
    let g = newGame(3, base);
    g = { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 } }, drives: [flow.drivesPerTeam, flow.drivesPerTeam] };
    const r = simTheirDrive(g, base, flow);
    expect(r.game.over).toBe(true);
    expect(nextOf(r.game)).toBe('over');
  });

  it('a whole game of AI-vs-AI snaps finishes, deterministically', () => {
    const play = (seed: number) => {
      let g = newGame(seed, base);
      for (let i = 0; i < 400 && !g.over; i++) {
        if (g.series.drive.offense === 1) g = simTheirDrive(g, base, flow).game;
        else {
          const n = nextPlay(g, base);
          g = finishPlay(g, yourSnap(g, ['insideZone', 'slants', 'mesh', 'power'][i % 4]!), 'x', n.config, flow).game;
        }
      }
      return g;
    };
    const a = play(9);
    expect(a.over).toBe(true);
    expect(a.drives).toEqual([flow.drivesPerTeam, flow.drivesPerTeam]);
    expect(play(9)).toEqual(a);
  });
});

describe('plays in words', () => {
  const r = (o: Partial<PlayResult>): PlayResult => ({ kind: 'run', outcome: 'run', reason: 'tackle', points: 0, timeMs: 0, yards: 0, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null, ...o });
  it('reads like a broadcast', () => {
    expect(describePlay(r({}), 'continue', 4).headline).toBe('Gain of 4');
    expect(describePlay(r({}), 'continue', -2).headline).toBe('Loss of 2');
    expect(describePlay(r({}), 'continue', 0).headline).toBe('No gain');
    expect(describePlay(r({}), 'firstDown', 12)).toEqual({ headline: 'First down', detail: 'Gain of 12' });
    expect(describePlay(r({ kind: 'receiverWins', outcome: 'touchdown' }), 'touchdown', 34)).toEqual({ headline: 'Touchdown!', detail: '34-yard score' });
    expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete', reason: 'arrival' }), 'continue', 0).headline).toBe('Incomplete');
    expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete', reason: 'pocketExpired' }), 'continue', 0).headline).toBe('Held it too long');
    expect(describePlay(r({ kind: 'sack', outcome: 'sack', reason: 'sack' }), 'continue', -6)).toEqual({ headline: 'Sacked', detail: 'Loss of 6' });
    expect(describePlay(r({ kind: 'defenderWins', outcome: 'interception' }), 'interception', 0).headline).toBe('Intercepted');
  });
});
