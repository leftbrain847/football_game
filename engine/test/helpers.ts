import {
  DEFAULT_GAME_CONFIG,
  createPlay,
  deepMerge,
  resolveConfig,
  step,
  type DeepPartial,
  type GameConfig,
  type PlaySetup,
  type PlayState,
  type PlayerInput,
  type ResolvedConfig,
} from '../src';

export const SETUP: PlaySetup = { seed: 42, down: 1, distance: 10, yardsToGoal: 30 };

/** Placeholder brains (QB never throws, defense holds) so rule tests aren't coupled to AI behaviour. */
const RULES_ONLY: DeepPartial<GameConfig> = { qb: { policy: 'pocketExpiry' }, defense: { policy: 'hold' } };

export function config(overrides: DeepPartial<GameConfig> = {}): ResolvedConfig {
  return resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, RULES_ONLY, overrides));
}

/** The shipped defaults, real QB and defense included. */
export function gameConfig(overrides: DeepPartial<GameConfig> = {}): ResolvedConfig {
  return resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, overrides));
}

/** Step `n` ticks with no inputs. */
export function idle(state: PlayState, n: number, cfg: ResolvedConfig): PlayState {
  let s = state;
  for (let i = 0; i < n; i++) s = step(s, [], cfg);
  return s;
}

export function play(cfg: ResolvedConfig, setup: PlaySetup = SETUP): PlayState {
  return createPlay(cfg, setup);
}

export function feed(state: PlayState, inputs: PlayerInput[], cfg: ResolvedConfig): PlayState {
  return step(state, inputs, cfg);
}

export function disk(state: PlayState, id: string) {
  const d = state.disks.find((x) => x.id === id);
  if (!d) throw new Error(`no disk ${id}`);
  return d;
}

export const speedOf = (v: { x: number; y: number }): number => Math.hypot(v.x, v.y);
