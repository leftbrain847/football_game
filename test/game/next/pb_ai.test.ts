import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { DEFAULT_NEXT_PB } from '../../../engine/src/config/next/pb';
import { newGame, theirCall, type AiPlay, type GameState } from '../../../src/game/session';
import { pbAiPlay, PB_AI } from '../../../src/game/next/pb_ai';

const base = DEFAULT_GAME_CONFIG;
const at = (seed: number, drive: Partial<GameState['series']['drive']> = {}): GameState => {
  const g = newGame(seed, base);
  return { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1, down: 1, distance: 10, yardsToGoal: 60, ...drive } } };
};
const added = (id: string) => DEFAULT_NEXT_PB.entries.find((e) => e.id === id);
const calls = (n: number, drive = {}): [AiPlay, AiPlay][] => Array.from({ length: n }, (_, i) => {
  const g = at(i + 1, drive), was = { playId: theirCall(g, base) };
  return [was, pbAiPlay(was, g, base)];
});

describe('new plays on their ball', () => {
  it('about a third of their calls become an added play of the same kind, and every one comes up', () => {
    const all = calls(1500), changed = all.filter(([a, b]) => a.playId !== b.playId);
    expect(changed.length / all.length).toBeGreaterThan(0.25);
    expect(changed.length / all.length).toBeLessThan(0.4);
    for (const [a, b] of changed) expect(added(b.playId)!.type).toBe(base.plays.entries.find((p) => p.id === a.playId)!.type);
    expect([...new Set(changed.map(([, b]) => b.playId))].sort()).toEqual(Object.keys(PB_AI.weights).sort());
    // Every weight names a real play, and every added play has one.
    expect(DEFAULT_NEXT_PB.entries.map((e) => e.id).sort()).toEqual(Object.keys(PB_AI.weights).sort());
  });

  it('the same snap gets the same call', () => {
    expect(calls(50)).toEqual(calls(50));
  });

  it('long yardage passes stay deep or behind blockers; near the goal line, on a try and from a staff nothing changes', () => {
    for (const [a, b] of calls(600, { down: 3, distance: 14 })) if (a.playId !== b.playId && added(b.playId)!.type === 'pass') expect(PB_AI.deep).toContain(b.playId);
    for (const [a, b] of calls(200, { yardsToGoal: 4, distance: 4 })) expect(b).toBe(a);
    const staff = { playId: 'insideZone', entry: {} } as unknown as AiPlay;
    for (let seed = 1; seed < 60; seed++) {
      expect(pbAiPlay(staff, at(seed), base)).toBe(staff);
      const play = { playId: 'insideZone' };
      expect(pbAiPlay(play, { ...at(seed), try: {} } as unknown as GameState, base)).toBe(play);
    }
  });
});
