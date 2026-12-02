import { describe, expect, it } from 'vitest';
import { CONFIG_ENUMS, DEFAULT_GAME_CONFIG, deepMerge, diskParams, resolveConfig } from '../src';
import { config } from './helpers';

describe('config', () => {
  it('defaults are plain JSON (round-trip unchanged)', () => {
    expect(JSON.parse(JSON.stringify(DEFAULT_GAME_CONFIG))).toEqual(DEFAULT_GAME_CONFIG);
  });

  it('deepMerge merges objects, replaces arrays and never mutates', () => {
    const base = { a: { b: 1, c: 2 }, list: [1, 2, 3] };
    const merged = deepMerge(base, { a: { c: 5 }, list: [9] });
    expect(merged).toEqual({ a: { b: 1, c: 5 }, list: [9] });
    expect(base).toEqual({ a: { b: 1, c: 2 }, list: [1, 2, 3] });
  });

  it('applies the selected difficulty level on top of the global config', () => {
    const rookie = config({ difficulty: { selectedId: 'rookie' } });
    const elite = config({ difficulty: { selectedId: 'elite' } });
    expect(rookie.defense.reactionDelayMs).toBeGreaterThan(elite.defense.reactionDelayMs);
    expect(rookie.formation.defenseCount).toBeLessThan(elite.formation.defenseCount);
    expect(rookie.defense.coverage).toBe(DEFAULT_GAME_CONFIG.defense.coverage);
  });

  it('layers global → sport → difficulty (later wins)', () => {
    const raw = deepMerge(DEFAULT_GAME_CONFIG, {
      sim: { pocketTimerMs: 1000 },
      sport: { overrides: { sim: { pocketTimerMs: 2000 }, qb: { ballSpeed: 18 } } },
    });
    raw.difficulty = {
      selectedId: 'x',
      levels: [{ id: 'x', label: 'X', overrides: { sim: { pocketTimerMs: 3000 } } }],
    };
    const resolved = resolveConfig(raw);
    expect(resolved.sim.pocketTimerMs).toBe(3000);
    expect(resolved.qb.ballSpeed).toBe(18);
  });

  it('throws on an unknown difficulty level', () => {
    expect(() => config({ difficulty: { selectedId: 'nope' } })).toThrow(/nope/);
  });

  it('per-disk overrides beat role defaults', () => {
    const cfg = config({ disks: { overrides: { o1: { maxSpeed: 12 } } } });
    expect(diskParams(cfg, { id: 'o1', role: 'WR' }).maxSpeed).toBe(12);
    expect(diskParams(cfg, { id: 'o2', role: 'WR' }).maxSpeed).toBe(cfg.disks.roles.WR.maxSpeed);
  });

  it('enum options cover the selectable policies', () => {
    expect(CONFIG_ENUMS['qb.policy']).toContain(DEFAULT_GAME_CONFIG.qb.policy);
    expect(CONFIG_ENUMS['defense.policy']).toContain(DEFAULT_GAME_CONFIG.defense.policy);
  });
});
