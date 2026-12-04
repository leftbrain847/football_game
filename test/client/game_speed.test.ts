import { describe, expect, it } from 'vitest';
import { GAME_SPEED, loadSpeed, parseSpeed, saveSpeed } from '../../src/client/game_speed';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

describe('game speed', () => {
  it('offers 0.25, 0.5, 0.75 and 1, defaulting to 1', () => {
    expect([...GAME_SPEED.options]).toEqual([0.25, 0.5, 0.75, 1]);
    expect(loadSpeed(null)).toBe(1);
    expect(loadSpeed(mem() as never)).toBe(1);
  });
  it('round-trips a choice and rejects anything else', () => {
    const s = mem();
    saveSpeed(s as never, 0.25);
    expect(loadSpeed(s as never)).toBe(0.25);
    for (const bad of ['0.3', 'fast', '', null, 2]) expect(parseSpeed(bad)).toBe(1);
  });
});
