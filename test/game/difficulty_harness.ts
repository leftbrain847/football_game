/**
 * Test harness for difficulty: a fixed, seeded set of your snaps (situations spread over downs, distances and field
 * position), played with the AI standing in for your thumbs, at a given difficulty. Same seeds, same snaps.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, runPlay, type GameConfig } from '../../engine/src';
import { difficultyLayer, type DifficultyAxis, type DifficultyConfig, type DifficultyId, DEFAULT_DIFFICULTY } from '../../src/game/difficulty';
import { DEFAULT_SCREEN, finishPlay, newGame, nextPlay, type GameState } from '../../src/game';

export const base: GameConfig = deepMerge(DEFAULT_GAME_CONFIG, {});

/** A situation from a snap's index: downs 1-3, 2-12 to go, the ball between their 20 and your 15. */
export function situation(i: number, seed: number, offense: 0 | 1 = 0): GameState {
  const g = newGame((seed + Math.imul(i + 1, 2654435761)) >>> 0, base);
  const h = Math.imul(i ^ 0x5bd1e995, 2246822519) >>> 0;
  const down = 1 + (h % 3);
  const distance = 2 + ((h >>> 3) % 11);
  const yardsToGoal = 20 + ((h >>> 9) % 66);
  return { ...g, series: { ...g.series, drive: { ...g.series.drive, offense, down, distance: Math.min(distance, yardsToGoal), yardsToGoal } } };
}

export interface SnapStats { snaps: number; yards: number; perPlay: number; completions: number; sacks: number; turnovers: number }

/**
 * Snaps of one kind at the given settings. `offense`: your ball (the AI plays your QB and carrier) or `defense`: their
 * ball (their offense against your AI defense; you would be playing one of those defenders).
 */
export function measure(axis: DifficultyAxis, settings: Record<DifficultyAxis, DifficultyId>, snaps: number, seed = 1, side: 'offense' | 'defense' = 'offense', d: DifficultyConfig = DEFAULT_DIFFICULTY): SnapStats {
  const plays = base.plays.entries.filter((p) => p.type === axis);
  let yards = 0, completions = 0, sacks = 0, turnovers = 0;
  for (let i = 0; i < snaps; i++) {
    const g = situation(i, seed, side === 'offense' ? 0 : 1);
    const playId = plays[i % plays.length]!.id;
    const n = nextPlay(g, base, null, null, [difficultyLayer(base, settings, axis, side, d)]);
    const auto = { ...n.config, qb: { ...n.config.qb, policy: 'heuristic' }, yac: { ...n.config.yac, carrier: { ...n.config.yac.carrier, control: 'auto' } } } as typeof n.config;
    const s = runPlay({ config: auto, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
    const r = finishPlay(g, s, playId, auto, DEFAULT_SCREEN.flow);
    yards += r.record.yards;
    if (s.result?.outcome === 'catch') completions++;
    if (s.result?.outcome === 'sack') sacks++;
    if (r.record.outcome === 'interception' || r.record.outcome === 'fumbleLost') turnovers++;
  }
  return { snaps, yards, perPlay: yards / snaps, completions, sacks, turnovers };
}
