import { describe, expect, it } from 'vitest';
import { GAME_SPEED, loadSpeed, openingSpeed, parseSpeed, saveSpeed } from '../../src/client/game_speed';
import { DEFAULT_TUTORIAL } from '../../src/game';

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
  it('the tutorial always opens at 0.5× whatever is saved, and never saves a change (games keep theirs)', () => {
    const s = mem();
    saveSpeed(s as never, 1);
    expect(DEFAULT_TUTORIAL.speed).toBe(0.5);
    expect(openingSpeed(s as never, DEFAULT_TUTORIAL.speed)).toEqual({ speed: 0.5, saves: false });
    saveSpeed(s as never, 0.25);
    expect(openingSpeed(s as never, DEFAULT_TUTORIAL.speed).speed).toBe(0.5);
    // A game opens at the saved speed and saves its changes.
    expect(openingSpeed(s as never, null)).toEqual({ speed: 0.25, saves: true });
  });
});
