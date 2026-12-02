import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, defenseLayer, runPlay } from '../../engine/src';
import { coverageLines, DEFAULT_DEFENSE_CALLS, newGame, nextPlay, playSeed, yourDefenseCall } from '../../src/game';

const base = deepMerge(DEFAULT_GAME_CONFIG, {});
const plays = DEFAULT_DEFENSE_CALLS.plays;
const theirBall = () => {
  const g = newGame(21, base);
  return { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 as const } }, drives: [1, 1] as [number, number] };
};
const sit = { down: 1, distance: 10, yardsToGoal: 75 };

describe('your defensive calls', () => {
  it('a handful of distinct calls, each a real coverage and pressure', () => {
    expect(plays.length).toBeGreaterThanOrEqual(6);
    expect(plays.length).toBeLessThanOrEqual(9);
    expect(new Set(plays.map((p) => p.id)).size).toBe(plays.length);
    for (const p of plays) {
      const call = yourDefenseCall(p, sit, base, 1);
      const cfg = resolveConfig(base, defenseLayer(call));
      const s = createPlay(cfg, { ...sit, seed: 1 });
      expect(s.disks.filter((d) => d.side === 'defense')).toHaveLength(11);
      expect(cfg.defense.coverage).toBe(p.coverage);
      expect(cfg.defense.rush.blitzers).toBe(p.blitzers);
    }
  });

  it('matches the personnel unless the call names a package', () => {
    const nickel = plays.find((p) => p.packageId === null)!;
    expect(yourDefenseCall(nickel, sit, base, 1).packageId).toBe('nickel');
    const stuff = plays.find((p) => p.id === 'runStuff')!;
    expect(yourDefenseCall(stuff, sit, base, 1).packageId).toBe('base43');
  });

  it('on their ball your call is the one played; on yours it is ignored', () => {
    const g = theirBall();
    const zero = yourDefenseCall(plays.find((p) => p.id === 'zeroBlitz')!, sit, base, playSeed(g));
    const n = nextPlay(g, base, zero);
    expect(n.config.defense.coverage).toBe('man');
    expect(n.config.defense.rush.blitzers).toBe(2);
    expect(n.config.qb.policy).toBe('heuristic');
    const mine = nextPlay(newGame(21, base), base, zero);
    expect(mine.config).toEqual(nextPlay(newGame(21, base), base).config);
    // The snap plays out headless with your call.
    const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }], log: false });
    expect(r.state.phase).toBe('resolved');
  });

  it('draws the coverage: zone circles, man lines, rush arrows', () => {
    const lines = (id: string) => {
      const call = yourDefenseCall(plays.find((p) => p.id === id)!, sit, base, 1);
      const cfg = resolveConfig(base, defenseLayer(call));
      return coverageLines(createPlay(cfg, { ...sit, seed: 1 }), cfg);
    };
    const c = DEFAULT_DEFENSE_CALLS.marks.colors;
    const cover2 = lines('cover2');
    expect(cover2.filter((l) => l.color === c.deep)).toHaveLength(2);
    expect(cover2.filter((l) => l.color === c.man)).toHaveLength(0);
    expect(cover2.filter((l) => l.color === c.rush)).toHaveLength(4);
    const zero = lines('zeroBlitz');
    expect(zero.filter((l) => l.color === c.man)).toHaveLength(5);
    expect(zero.filter((l) => l.color === c.rush)).toHaveLength(6);
    expect(lines('quarters').filter((l) => l.color === c.deep)).toHaveLength(4);
    for (const l of cover2) expect(l.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  });
});
