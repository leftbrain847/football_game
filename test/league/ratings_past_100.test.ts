/** A league whose shapes let ratings past 100 (or below 0) plays its simmed games with them, as the game you play does. */
import { describe, expect, it } from 'vitest';
import { matchLineups } from '../../src/franchise/bridge';
import { applySandbox, limitsOf, type PlayerShape } from '../../src/league/sandbox';
import { worldOf } from '../../src/league/saved';
import { gameFranchise, playJob } from '../../src/league/season';
import { SMALL, smallFranchise } from './fixtures';

const f = smallFranchise(31), [home, away] = f.league.teams.map((t) => t.id) as [string, string];
const shaped = (median: number): PlayerShape => { const [min, max] = limitsOf('RB', 'athletic'); return { RB: { athletic: { median, p25: median - 5, p75: median + 5, min, max } } }; };
const speeds = (s: typeof f): number[] => Object.values(matchLineups(s, home, away)![0].slots).flat().filter((p) => p.position === 'RB').map((p) => p.ratings.speed);

describe('ratings past the usual range in simmed games', () => {
  it('a simmed game reads the very men your own game reads, above 100 and below 0', () => {
    for (const median of [140, -20]) {
      const s = applySandbox(worldOf(f), { players: shaped(median) }, { reshapeNow: true }).franchise;
      expect(speeds(gameFranchise(s))).toEqual(speeds(s));
      expect(speeds(s).some((v) => v > 100 || v < 0)).toBe(true);
    }
  });

  it('and plays the same game either way', () => {
    const w = applySandbox(worldOf(f), { players: shaped(140) }, { reshapeNow: true }), job = { home, away, seed: 7, injuries: [] };
    const game = { ...SMALL.game, engine: { ...w.rules, ...SMALL.game.engine } };
    expect(playJob({ franchise: gameFranchise(w.franchise), game }, job)).toEqual(playJob({ franchise: w.franchise, game }, job));
  });

  it('a league with nothing shaped sends no more to its games than before', () => {
    expect(gameFranchise(f).extra).toEqual({});
    expect(gameFranchise({ ...f, extra: { depth: 1, sandbox: {}, league: 2 } }).extra).toEqual({ depth: 1 });
  });
});
