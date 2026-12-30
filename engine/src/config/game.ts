import { deepMerge, type DeepPartial } from '../math/merge';
import { DEFAULT_MOTIONS, type MotionLibrary } from '../routes/motionLibrary';
import { DEFAULT_QB_SLIDES, type QbSlideLibrary } from '../routes/qbSlideLibrary';
import { DEFAULT_ROUTES, type RouteLibrary } from '../routes/routeLibrary';
import { FOOTBALL } from '../sports/football';
import { DEFAULT_ASSIST, type AssistConfig } from './assist';
import { DEFAULT_DEFENSE, type DefensePolicyConfig } from './defense';
import { DEFAULT_DEFENDER, type DefenderControlConfig } from './defender';
import { DEFAULT_DIFFICULTY, type DifficultyConfig } from './difficulty';
import { DEFAULT_DISKS, type DiskConfig } from './disk';
import { DEFAULT_FORMATION, type FormationConfig } from './formation';
import { DEFAULT_QB, type QbPolicyConfig } from './qb';
import { DEFAULT_RESOLUTION, type ResolutionConfig } from './resolution';
import { DEFAULT_PLAYBOOK, type PlaybookConfig } from './playbook';
import { DEFAULT_YAC, type YacConfig } from './yac';
import { DEFAULT_MOVES, type MovesConfig } from './moves';
import { DEFAULT_DRILL, type DrillConfig } from './drill';
import { DEFAULT_LINE, type LineConfig } from './line';
import { DEFAULT_RUN, type RunConfig } from './run';
import { DEFAULT_DEFENSE_CALLER, DEFAULT_OFFENSE_CALLER, DEFAULT_PLAYS, type DefenseCallerConfig, type OffenseCallerConfig, type PlaysConfig } from './plays';
import { DEFAULT_VIEW, type ViewConfig } from './view';
import { DEFAULT_RATINGS, type RatingsConfig } from './ratings';
import { DEFAULT_BODY, type BodyConfig } from './body';
import { DEFAULT_SPECIAL_TEAMS, type SpecialTeamsConfig } from './specialTeams';
import { DEFAULT_CLOCK, type ClockConfig } from './clock';
import { DEFAULT_CLOCK_PLAYS, type ClockPlaysConfig } from './clockPlays';
import { DEFAULT_SIM, type SimConfig } from './sim';
import type { SportConfig } from './sport';
import { DEFAULT_CUSTOM_RULES, type CustomRulesConfig } from './customRules';
import { DEFAULT_NEXT, type NextConfig } from './next';
import { DEFAULT_FORMATION_RULES, type FormationRulesConfig } from './formationRules';

/** The domains that sport and difficulty layers may override. */
export interface LayeredConfig {
  sim: SimConfig;
  disks: DiskConfig;
  formation: FormationConfig;
  routes: RouteLibrary;
  motions: MotionLibrary;
  qbSlides: QbSlideLibrary;
  qb: QbPolicyConfig;
  defense: DefensePolicyConfig;
  resolution: ResolutionConfig;
  playbook: PlaybookConfig;
  yac: YacConfig;
  moves: MovesConfig;
  /** Drill rows: waiting tacklers spawned ahead of the carrier (`config/drill.ts`); off by default. */
  drill: DrillConfig;
  assist: AssistConfig;
  line: LineConfig;
  run: RunConfig;
  plays: PlaysConfig;
  defenseCaller: DefenseCallerConfig;
  offenseCaller: OffenseCallerConfig;
  view: ViewConfig;
  ratings: RatingsConfig;
  /** Size and weight in contact (`config/body.ts`). */
  body: BodyConfig;
  /** The person playing one defender (`sim/human.ts`). */
  defender: DefenderControlConfig;
  specialTeams: SpecialTeamsConfig;
  clock: ClockConfig;
  /** The kneel and the spike (`config/clockPlays.ts`): `call` is null except on such a snap. */
  clockPlays: ClockPlaysConfig;
  /** House rules: WHEN … THEN … from a fixed catalogue (`config/customRules.ts`); empty by default. */
  customRules: CustomRulesConfig;
  /** Formation rules the play designer and the staffs hold plays to (`config/formationRules.ts`); empty = standard. The engine doesn't read it. */
  formationRules: FormationRulesConfig;
  /** Next gameplay (`config/next/`): every feature off by default; only the game screen turns them on. */
  next: NextConfig;
}

/** Everything the engine reads. The settings page edits this object. */
export interface GameConfig extends LayeredConfig {
  sport: SportConfig;
  difficulty: DifficultyConfig;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  sport: FOOTBALL,
  sim: DEFAULT_SIM,
  disks: DEFAULT_DISKS,
  formation: DEFAULT_FORMATION,
  routes: DEFAULT_ROUTES,
  motions: DEFAULT_MOTIONS,
  qbSlides: DEFAULT_QB_SLIDES,
  qb: DEFAULT_QB,
  defense: DEFAULT_DEFENSE,
  resolution: DEFAULT_RESOLUTION,
  playbook: DEFAULT_PLAYBOOK,
  yac: DEFAULT_YAC,
  moves: DEFAULT_MOVES,
  drill: DEFAULT_DRILL,
  assist: DEFAULT_ASSIST,
  line: DEFAULT_LINE,
  run: DEFAULT_RUN,
  plays: DEFAULT_PLAYS,
  defenseCaller: DEFAULT_DEFENSE_CALLER,
  offenseCaller: DEFAULT_OFFENSE_CALLER,
  view: DEFAULT_VIEW,
  ratings: DEFAULT_RATINGS,
  body: DEFAULT_BODY,
  defender: DEFAULT_DEFENDER,
  specialTeams: DEFAULT_SPECIAL_TEAMS,
  clock: DEFAULT_CLOCK,
  clockPlays: DEFAULT_CLOCK_PLAYS,
  customRules: DEFAULT_CUSTOM_RULES,
  formationRules: DEFAULT_FORMATION_RULES,
  next: DEFAULT_NEXT,
  difficulty: DEFAULT_DIFFICULTY,
};

declare const resolvedBrand: unique symbol;

/** A config that has been through `resolveConfig`. The engine only accepts these. */
export type ResolvedConfig = GameConfig & { readonly [resolvedBrand]: true };

/**
 * Flatten the layers: global → sport overrides → selected difficulty level →
 * any extra `layers` (e.g. a play's own adjustments).
 * Policy params live in `qb` / `defense`; per-disk params in `disks.overrides`.
 * Throws if the selected difficulty level does not exist.
 */
export function resolveConfig(config: GameConfig, ...layers: DeepPartial<LayeredConfig>[]): ResolvedConfig {
  return resolver(config)(...layers);
}

/**
 * `resolveConfig(config, ...first, ...more)` for many `more` on the same start: the layers they share are laid once.
 * `config` and `first` must not change while it is used.
 */
export function resolver(config: GameConfig, ...first: DeepPartial<LayeredConfig>[]): (...more: DeepPartial<LayeredConfig>[]) => ResolvedConfig {
  const level = config.difficulty.levels.find((l) => l.id === config.difficulty.selectedId);
  if (!level) throw new Error(`Unknown difficulty level "${config.difficulty.selectedId}"`);
  const { sport, difficulty, ...layered } = config;
  const start = deepMerge<LayeredConfig>(layered, sport.overrides, level.overrides, ...first);
  return (...more) => finished(deepMerge<LayeredConfig>(start, ...more), sport, difficulty);
}

/** The last of `resolveConfig`: what the merged layers themselves ask for. */
function finished(merged: LayeredConfig, sport: GameConfig['sport'], difficulty: GameConfig['difficulty']): ResolvedConfig {
  // The defense's call plays its own rules on top (`defense.calls[coverage].rules`: the sink's zone depths …).
  const rules = merged.defense.calls[merged.defense.coverage]?.rules;
  const called = rules && Object.keys(rules).length > 0 ? deepMerge<LayeredConfig>(merged, rules as DeepPartial<LayeredConfig>) : merged;
  return { ...withJumpPhysics(called), sport, difficulty } as ResolvedConfig;
}

/**
 * A value under a switch's physics (`withJumpPhysics`): the new default `next` where the value is still the default it
 * replaces (`was`). A value somebody set to 0 or 1 is meant as it stands (never, always; off, whole) and passes
 * through. Any other changed value keeps the proportion it holds to `was`, on `next` (a league's ×0.3 dial is ×0.3 of
 * the new value); where `was` is 0 there is no proportion and it stands as it is.
 *
 * What this cannot tell: a value stated equal to `was` from one nobody set (both read as untouched and become
 * `next`). A switch whose overrides must be honoured exactly should replace nothing (`moves.ai.ev` replaces nothing).
 */
export function evScaled(now: number, was: number, next: number): number {
  if (now === was) return next;
  // `+ 0`: never a negative zero.
  if (now === 0 || now === 1 || was === 0) return now + 0;
  return next * (now / was);
}

/**
 * `next.du.ai.enabled`: its physics (`next.du.ai.physics`, config/next/du.ts) laid under the config as new defaults of
 * the values they replace, for everybody who plays a ball in the air (a person's man too), each kept in the proportion
 * it holds to the shipped default (`evScaled`). Off: the config as it came.
 */
export function withJumpPhysics<T extends LayeredConfig>(config: T): T {
  const du = config.next.du;
  if (!du.ai.enabled) return config;
  const P = du.ai.physics, D = DEFAULT_GAME_CONFIG.next.du;
  const of = (how: 'pick' | 'swat', k: 'bonus' | 'reachScale'): number => evScaled(du.jump[how][k], D.jump[how][k], P.jump[how][k]);
  return {
    ...config,
    next: {
      ...config.next,
      du: {
        ...du,
        flat: evScaled(du.flat, D.flat, P.flat),
        jump: {
          pick: { ...du.jump.pick, bonus: of('pick', 'bonus'), reachScale: of('pick', 'reachScale'), interceptChance: evScaled(du.jump.pick.interceptChance, D.jump.pick.interceptChance, P.jump.pick.interceptChance) },
          swat: { ...du.jump.swat, bonus: of('swat', 'bonus'), reachScale: of('swat', 'reachScale') },
        },
      },
    },
  };
}
