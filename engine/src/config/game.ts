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
import { AI_MOVE_KINDS, DEFAULT_MOVES, type MovesConfig } from './moves';
import { DEFAULT_DRILL, type DrillConfig } from './drill';
import { DEFAULT_LINE, type LineConfig } from './line';
import { DEFAULT_RUN, type RunConfig } from './run';
import { DEFAULT_DEFENSE_CALLER, DEFAULT_OFFENSE_CALLER, DEFAULT_PLAYS, type DefenseCallerConfig, type OffenseCallerConfig, type PlaysConfig } from './plays';
import { DEFAULT_VIEW, type ViewConfig } from './view';
import { DEFAULT_RATINGS, type RatingsConfig } from './ratings';
import { DEFAULT_BODY, type BodyConfig } from './body';
import { DEFAULT_SPECIAL_TEAMS, type SpecialTeamsConfig } from './specialTeams';
import { DEFAULT_CLOCK, type ClockConfig } from './clock';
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
  const level = config.difficulty.levels.find((l) => l.id === config.difficulty.selectedId);
  if (!level) throw new Error(`Unknown difficulty level "${config.difficulty.selectedId}"`);
  const { sport, difficulty, ...layered } = config;
  const merged = deepMerge<LayeredConfig>(layered, sport.overrides, level.overrides, ...layers);
  // The defense's call plays its own rules on top (`defense.calls[coverage].rules`: the sink's zone depths …).
  const rules = merged.defense.calls[merged.defense.coverage]?.rules;
  const called = rules && Object.keys(rules).length > 0 ? deepMerge<LayeredConfig>(merged, rules as DeepPartial<LayeredConfig>) : merged;
  return { ...withJumpPhysics(withEvPhysics(called)), sport, difficulty } as ResolvedConfig;
}

/**
 * A value under the switch's physics: the new default `next`, kept in the same proportion to it that the value now
 * holds to the default it replaces (`was`). Untouched (the value is still `was`): exactly `next`. Overridden by a
 * league's dial, a difficulty level, a tutorial or a drill: their change stands on top of the new default (a ×0.3 is
 * ×0.3 of the new value; a 0 stays 0). Where the replaced default is 0 there is no proportion: an override stands as
 * it is.
 */
export function evScaled(now: number, was: number, next: number): number {
  if (now === was) return next;
  // `+ 0`: never a negative zero.
  return was === 0 ? now : next * (now / was) + 0;
}

/**
 * `moves.ai.ev.enabled`: its physics (`EvPhysics`, config/moves.ts) laid under the config as new defaults for the
 * values they replace, for everybody who makes a move or a tackle (a person too). Every other layer still counts:
 * each value keeps the proportion it holds to the shipped default (`evScaled`), so a league's physics dials, a
 * difficulty level's tackling, the tutorial's and the drills' settings do what they did, on the new values. Off: the
 * config as it came.
 */
export function withEvPhysics<T extends LayeredConfig>(config: T): T {
  const ev = config.moves.ai.ev;
  if (!ev.enabled) return config;
  const P = ev.physics, D = DEFAULT_GAME_CONFIG;
  const kinds = { ...config.moves.moves };
  for (const k of AI_MOVE_KINDS) {
    const now = kinds[k], was = D.moves.moves[k], next = P.moves[k];
    kinds[k] = {
      ...now,
      base: evScaled(now.base, was.base, next.base),
      speedKeep: evScaled(now.speedKeep, was.speedKeep, next.speedKeep),
      failTackleFactor: evScaled(now.failTackleFactor, was.failTackleFactor, next.failTackleFactor),
      exposedMs: evScaled(now.exposedMs, was.exposedMs, next.exposedMs),
      fumbleFactor: evScaled(now.fumbleFactor, was.fumbleFactor, next.fumbleFactor),
    };
  }
  const T0 = config.yac.tackle, TD = D.yac.tackle, S0 = config.next.bc.stumble, SD = D.next.bc.stumble;
  return {
    ...config,
    moves: { ...config.moves, moves: kinds },
    yac: {
      ...config.yac,
      tackle: {
        ...T0,
        fallForwardYds: evScaled(T0.fallForwardYds, TD.fallForwardYds, P.tackle.fallForwardYds),
        chancePerTick: evScaled(T0.chancePerTick, TD.chancePerTick, P.tackle.chancePerTick),
        maxChance: evScaled(T0.maxChance, TD.maxChance, P.tackle.maxChance),
        fromBehindFactor: evScaled(T0.fromBehindFactor, TD.fromBehindFactor, P.tackle.fromBehindFactor),
      },
    },
    next: { ...config.next, bc: { ...config.next.bc, stumble: { ...S0, glance: evScaled(S0.glance, SD.glance, P.glance), glanceBehind: evScaled(S0.glanceBehind, SD.glanceBehind, P.glanceBehind) } } },
  };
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
