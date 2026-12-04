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
    expect(describePlay(r({}), 'continue', 4)).toEqual({ headline: 'Gain of 4', detail: 'Run' });
    expect(describePlay(r({ kind: 'receiverWins', outcome: 'catch' }), 'continue', 7)).toEqual({ headline: 'Gain of 7', detail: 'Complete' });
    expect(describePlay(r({}), 'firstDown', 12)).toEqual({ headline: 'First down', detail: 'Gain of 12' });
    expect(describePlay(r({ kind: 'receiverWins', outcome: 'touchdown' }), 'touchdown', 34)).toEqual({ headline: 'Touchdown!', detail: '34-yard pass' });
    expect(describePlay(r({ outcome: 'touchdown' }), 'touchdown', 9)).toEqual({ headline: 'Touchdown!', detail: '9-yard run' });
    expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete', reason: 'arrival' }), 'continue', 0)).toEqual({ headline: 'Incomplete', detail: '' });
    expect(describePlay(r({ kind: 'tipped', outcome: 'incomplete', reason: 'arrival' }), 'continue', 0)).toEqual({ headline: 'Incomplete', detail: 'Broken up' });
    expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete', reason: 'throwaway' }), 'continue', 0)).toEqual({ headline: 'Thrown away', detail: '' });
    expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete', reason: 'pocketExpired' }), 'continue', 0).headline).toBe('Held it too long');
    expect(describePlay(r({ kind: 'sack', outcome: 'sack', reason: 'sack' }), 'continue', -6)).toEqual({ headline: 'Sacked', detail: 'Loss of 6' });
    expect(describePlay(r({ kind: 'defenderWins', outcome: 'interception' }), 'interception', 0)).toEqual({ headline: 'Intercepted', detail: '' });
    expect(describePlay(r({ kind: 'fumbleLost', outcome: 'fumble' }), 'fumbleLost', 3)).toEqual({ headline: 'Fumble lost', detail: '' });
    expect(describePlay(r({}), 'safety', -2)).toEqual({ headline: 'Safety', detail: 'Two points the other way' });
    expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete' }), 'turnoverOnDowns', 0)).toEqual({ headline: 'Turnover on downs', detail: 'Incomplete' });
    expect(describePlay(r({}), 'turnoverOnDowns', 1)).toEqual({ headline: 'Turnover on downs', detail: 'Gain of 1' });
  });

  describe('with franchise names', () => {
    const onField = {
      o5: { firstName: 'Gus', lastName: 'Blakely', jersey: 43 },
      o2: { firstName: 'Ray', lastName: 'Wexler', jersey: 84 },
      d4: { firstName: 'Ana', lastName: 'Quezada', jersey: 25 },
      d1: { firstName: 'Obi', lastName: 'Okafor', jersey: 91 },
    };
    const n = { onField };
    it('a run names the ball carrier, never "intended for"', () => {
      const run = r({ targetId: 'o5', winnerId: 'o5', tacklerId: 'd4' });
      expect(describePlay(run, 'continue', 11, n)).toEqual({ headline: 'Gain of 11', detail: 'Run by #43 G. Blakely, tackled by #25 A. Quezada' });
      expect(describePlay(run, 'firstDown', 11, n)).toEqual({ headline: 'First down', detail: 'Gain of 11 · Run by #43 G. Blakely' });
      expect(describePlay({ ...run, tacklerId: null, reason: 'outOfBounds' }, 'continue', 3, n).detail).toBe('Run by #43 G. Blakely');
      expect(describePlay({ ...run, outcome: 'touchdown', tacklerId: null }, 'touchdown', 22, n).detail).toBe('22-yard run by #43 G. Blakely');
      for (const o of ['continue', 'firstDown', 'touchdown', 'turnoverOnDowns'] as const) expect(describePlay(run, o, 5, n).detail).not.toContain('Intended');
    });
    it('a pass names the receiver; an incompletion who it was for', () => {
      const pass = r({ kind: 'receiverWins', outcome: 'catch', targetId: 'o2', winnerId: 'o2', tacklerId: 'd4' });
      expect(describePlay(pass, 'continue', 7, n).detail).toBe('Caught by #84 R. Wexler, tackled by #25 A. Quezada');
      expect(describePlay({ ...pass, outcome: 'touchdown', tacklerId: null }, 'touchdown', 34, n).detail).toBe('34-yard pass to #84 R. Wexler');
      expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete', reason: 'arrival', targetId: 'o2' }), 'continue', 0, n).detail).toBe('Intended for #84 R. Wexler');
      expect(describePlay(r({ kind: 'noContest', outcome: 'incomplete', reason: 'throwaway' }), 'continue', 0, n).detail).toBe('');
    });
    it('the defense: sacks, picks and strips name who made them, or you', () => {
      const sack = r({ kind: 'sack', outcome: 'sack', reason: 'sack', winnerId: 'd1', tacklerId: 'd1' });
      expect(describePlay(sack, 'continue', -6, n)).toEqual({ headline: 'Sacked', detail: 'Loss of 6 · #91 O. Okafor' });
      expect(describePlay(sack, 'continue', -6, { ...n, you: 'd1' }).detail).toBe('Loss of 6 · your sack');
      const pick = r({ kind: 'defenderWins', outcome: 'interception', reason: 'arrival', targetId: 'o2', winnerId: 'd4' });
      expect(describePlay(pick, 'interception', 0, n).detail).toBe('Picked off by #25 A. Quezada');
      expect(describePlay(pick, 'interception', 0, { you: 'd4' }).detail).toBe('You picked it off!');
      const strip = r({ kind: 'fumbleLost', outcome: 'fumble', targetId: 'o5', winnerId: 'd4', tacklerId: 'd4' });
      expect(describePlay(strip, 'fumbleLost', 2, n)).toEqual({ headline: 'Fumble lost', detail: 'Stripped by #25 A. Quezada' });
      expect(describePlay(r({ targetId: 'o5', winnerId: 'o5', tacklerId: 'd4' }), 'continue', 2, { ...n, you: 'd4' }).detail).toBe('Run by #43 G. Blakely · your tackle');
      expect(describePlay(r({ tacklerId: 'd4' }), 'continue', 2, { you: 'd4' }).detail).toBe('Run · your tackle');
    });
  });
});
