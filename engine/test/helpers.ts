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

/**
 * RedZone's small-sided game (QB + 4 receivers v 4 generic defenders, no
 * line, no rush), which the inherited rule tests were written against.
 */
export const SMALL_SIDED: DeepPartial<GameConfig> = {
  formation: { offenseCount: 5, defenseCount: 4, lineCount: 0, defensePackageId: null, backDepthYds: 7, backOffsetYds: 2.5, teSplitYds: 4 },
  qbSlides: { defaultSlideId: 'hold' },
  defense: { zone: { deepSidelineMarginYds: 8, deepRadiusYds: 8, deepCushionYds: 0 }, man: { maxCushionYds: 1.5 }, speedMultiplier: 0.95 },
  yac: { maxMs: 2500, tackle: { fallForwardYds: 0, marginYds: 0 }, carrier: { speedFactor: 0.95 } },
  sim: { pocketTimerMs: 3500 },
  // RedZone's catch (nearest man takes it) and its instant-release QB who reads every receiver all the time.
  resolution: { winner: 'nearest', groundScore: null, interceptChance: 1 },
  qb: { releaseMs: 0, reads: { enabled: false } },
};

/** Small-sided, with placeholder brains. */
export function config(overrides: DeepPartial<GameConfig> = {}): ResolvedConfig {
  return resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, SMALL_SIDED, RULES_ONLY, overrides));
}

/** Small-sided, with the shipped QB and defense. */
export function gameConfig(overrides: DeepPartial<GameConfig> = {}): ResolvedConfig {
  return resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, SMALL_SIDED, overrides));
}

/** The shipped defaults: 11 on 11. */
export function fullConfig(overrides: DeepPartial<GameConfig> = {}): ResolvedConfig {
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
