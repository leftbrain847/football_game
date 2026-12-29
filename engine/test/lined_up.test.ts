/** `linedUp` (where everyone stands at tick 0, without building the play) and `resolver` (layers laid on a shared start) are only faster ways to the same answer. */
import { describe, expect, it } from 'vitest';
import { COVERAGE_TYPES, createPlay, DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, linedUp, NEXT_ALL_ON, resolveConfig, resolver, type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup } from '../src';

const HONEST: DeepPartial<LayeredConfig> = { defense: { disguise: { rate: 0 } } };
const base = deepMerge(DEFAULT_GAME_CONFIG, NEXT_ALL_ON as DeepPartial<GameConfig>);
const stand = (s: { losY: number; spotX: number; disks: readonly { id: string; side: string; role: string; pos: { x: number; y: number } }[] }): unknown => ({ losY: s.losY, spotX: s.spotX, men: s.disks.map((d) => [d.id, d.side, d.role, d.pos.x, d.pos.y]) });

describe('linedUp stands everyone where createPlay does', () => {
  const others: [string, DeepPartial<LayeredConfig>][] = [
    ['as it is', {}], ['flipped', { formation: { mirror: true } }], ['shaded', { defense: { shade: { yds: 2 } } }], ['every corner up', { next: { mn: { press: { call: 'press' } } } }],
    ['a coach guards the X', { defense: { duties: { d9: { kind: 'guard', targetId: 'o1' } } } }], ['disguised', { defense: { disguise: { rate: 1 } } }], ['press off', { next: { mn: { press: { enabled: false } } } }],
  ];
  it.each(others)('%s: every call, blitz and package, from three spots', (_, layer) => {
    let pressed = 0;
    for (const coverage of COVERAGE_TYPES) for (const blitzers of [0, 2]) for (const { id } of base.formation.defensePackages) for (const [i, yardsToGoal] of [75, 40, 4].entries()) {
      const c = resolveConfig(base, defenseLayer({ packageId: id, coverage, blitzers }), layer);
      const setup: PlaySetup = { seed: 100 * i + blitzers + 1, down: 1 + i, distance: [10, 2, 4][i]!, yardsToGoal, spotX: 22 + 4 * i, ratings: { d8: { coverage: 95 }, o1: { speed: 80 } } };
      const play = createPlay(c, setup);
      expect(stand(linedUp(c, setup))).toEqual(stand(play));
      if (play.disks.some((d) => d.pos.y !== d.home.y)) pressed++;
    }
    // The case that matters is really in here: men who left their spots to press.
    if (_ === 'as it is' || _ === 'every corner up') expect(pressed).toBeGreaterThan(0);
  });
});

it('a resolver lays its layers as resolveConfig does', () => {
  const first: DeepPartial<LayeredConfig> = { formation: { mirror: true }, defense: { shade: { yds: 1 } } };
  for (const coverage of COVERAGE_TYPES) {
    const more = [defenseLayer({ packageId: base.formation.defensePackages[0]!.id, coverage, blitzers: 1 }), HONEST];
    expect(JSON.stringify(resolver(base, first)(...more))).toBe(JSON.stringify(resolveConfig(base, first, ...more)));
  }
  expect(JSON.stringify(resolver(base)())).toBe(JSON.stringify(resolveConfig(base)));
});
