import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, step, type DeepPartial, type GameConfig, type PlayState } from '../src';
import { chipShed, chipSpeed } from '../src/sim/next/ol_chip';

// The rush's own stunts and late blitzes (`next.ol.rush`) are off here: they have their own tests.
const cfgOf = (over: DeepPartial<GameConfig> = {}, on = true) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' }, sim: { pocketTimerMs: 10000, maxPlayDurationMs: 10000 }, next: { ol: { enabled: on, rush: { enabled: false } } } }, over), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 }));
/** A pass snap; `edge` is the rating of the right end (the back lines up on his side). */
function snapOf(cfg: ReturnType<typeof cfgOf>, seed: number, edge: number, playId = 'fourVerticals'): PlayState {
  const s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  const rated = { ...s, disks: s.disks.map((d) => (d.id === 'd3' ? { ...d, ratings: { passRush: edge, strength: edge, speed: edge } } : d)) };
  return step(rated, [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
}
const run = (s: PlayState, cfg: ReturnType<typeof cfgOf>, untilMs: number, seen: string[] = []): PlayState => {
  while (s.phase === 'live' && s.timeMs < untilMs) { s = step(s, [], cfg); seen.push(...s.events.map((e) => e.type)); }
  return s;
};

describe('chips (next.ol.chip)', () => {
  it('asks the back for help on an edge who beats his tackle, and nobody for an even matchup', () => {
    const cfg = cfgOf();
    expect(snapOf(cfg, 1, 50).line!.chips).toBeUndefined();
    expect(snapOf(cfg, 1, 95).line!.chips).toMatchObject({ o5: { rusherId: 'd3' } });
  });

  it('never asks an early read, a play fake, or anyone with chips or the feature off', () => {
    expect(snapOf(cfgOf({ next: { ol: { chip: { keepReads: 5 } } } }), 1, 95).line!.chips).toBeUndefined();
    expect(snapOf(cfgOf(), 1, 95, 'paBoot').line?.chips).toBeUndefined();
    expect(snapOf(cfgOf({ next: { ol: { chip: { enabled: false } } } }), 1, 95).line!.chips).toBeUndefined();
    expect(snapOf(cfgOf({}, false), 1, 95).line!.chips).toBeUndefined();
  });

  it('he bumps his man once, then runs his route, later than he would have', () => {
    const cfg = cfgOf(), none = cfgOf({ next: { ol: { chip: { enabled: false } } } });
    const seen: string[] = [];
    const s = run(snapOf(cfg, 3, 95), cfg, 2000, seen);
    expect(seen.filter((t) => t === 'chip')).toHaveLength(1);
    expect(s.line!.chips).toBeUndefined();
    const wide = (p: PlayState) => Math.abs(p.disks.find((d) => d.id === 'o5')!.pos.x - p.spotX);
    const free = run(snapOf(none, 3, 95), none, 2000);
    expect(wide(s)).toBeGreaterThan(6);
    expect(wide(s)).toBeLessThan(wide(free) - 2);
  });

  it('a star edge gets home less often by 2.5 s', () => {
    const home = (cfg: ReturnType<typeof cfgOf>) => {
      let n = 0;
      for (let seed = 1; seed <= 150; seed++) if (run(snapOf(cfg, seed, 95), cfg, 2500).result?.reason === 'sack') n++;
      return n / 150;
    };
    expect(home(cfgOf())).toBeLessThan(home(cfgOf({ next: { ol: { chip: { enabled: false } } } })) - 0.08);
  });

  it('wears off, and a heavier chipper does more', () => {
    const cfg = cfgOf(), C = cfg.next.ol.chip;
    expect(chipSpeed(undefined, 0, cfg)).toBe(1);
    expect(chipSpeed({ atMs: 0, force: 1 }, 0, cfg)).toBeCloseTo(C.speedFactor, 9);
    expect(chipSpeed({ atMs: 0, force: 1.3 }, 0, cfg)).toBeLessThan(C.speedFactor);
    expect(chipSpeed({ atMs: 0, force: 1 }, C.slowMs, cfg)).toBe(1);
    expect(chipShed({ atMs: 0, force: 1 }, C.steadyMs - 1, cfg)).toBeCloseTo(C.shedFactor, 9);
    expect(chipShed({ atMs: 0, force: 1 }, C.steadyMs, cfg)).toBe(1);
  });
});
