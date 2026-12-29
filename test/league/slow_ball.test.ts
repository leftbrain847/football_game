/** A league whose throws hang past the end of the play still plays its games out (`engine/src/sim/timeUp.ts`). */
import { describe, expect, it } from 'vitest';
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { playGame } from '../../src/league';
import { physicsLayer } from '../../src/league/sandbox/physics';
import { smallFranchise, SMALL } from './fixtures';

const f = smallFranchise(11), [home, away] = f.league.teams.map((t) => t.id) as [string, string];
const game = (physics: Parameters<typeof physicsLayer>[0], seed: number) =>
  playGame(f, home, away, seed, { config: { ...SMALL.game, engine: deepMerge(SMALL.game.engine as GameConfig, physicsLayer(physics) as DeepPartial<GameConfig>) as DeepPartial<GameConfig> }, log: true });

describe('the slowest throws and the least gravity the dials allow', () => {
  for (const physics of [{ throwSpeed: 2 }, { gravity: 0.02 }]) {
    it(`${JSON.stringify(physics)}: the games end, with passes thrown`, () => {
      for (let seed = 1; seed <= 3; seed++) {
        const r = game(physics, seed), attempts = Object.values(r.box.lines).reduce((n, l) => n + (l.pa ?? 0), 0);
        expect(r.plays).toBeGreaterThan(0);
        expect(attempts).toBeGreaterThan(0);
      }
    });
  }
});
