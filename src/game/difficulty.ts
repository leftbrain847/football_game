/**
 * Difficulty for games you play against the AI: two settings, the running game and the passing game, set apart so
 * each can be tuned on its own (passing has played much easier than running here; J expects to bridge that by hand
 * before the two are ever merged into one setting).
 *
 * A level is a config layer for one snap, built here and passed in by the game screen only. It tilts the matchup
 * between the defense and the offense on that snap: on your ball the AI defense gets the edge as the level rises
 * (quicker reads, stickier coverage, a faster rush, sharper tackling, stronger shedding of run blocks); on their ball
 * the edge flips to the AI offense you are defending. Which setting a snap uses comes from that snap's play: your
 * play when you have the ball, the AI's play when you defend it. Nothing is hidden or rubber-banded: every knob is a
 * rule both sides already play by, the same for every player on the field.
 *
 * Isolation: AI-vs-AI football (Sim drive, the league, the franchise sim) never sees this. Only the game screen
 * (`src/client/game/screen.ts`) imports it, and `nextPlay` takes the layer as an explicit argument. This file is
 * deliberately not re-exported from `src/game/index.ts`, and a test fails if anything under `engine/src`,
 * `src/league` or `src/franchise` can reach it.
 */
import { DEFAULT_GAME_CONFIG, resolveConfig, type DeepPartial, type GameConfig, type LayeredConfig, type PlayDef } from '../../engine/src';
import { AS_BUILT, type ReadLevel, type ReadLevels } from './next/ad_level';

/** The two settings. */
export type DifficultyAxis = 'run' | 'pass';
export const DIFFICULTY_AXES: readonly DifficultyAxis[] = ['run', 'pass'];

export type DifficultyId = 'rookie' | 'pro' | 'allPro' | 'legend' | 'hallOfFame';

/**
 * The names before the ladder moved up one (J, 2026-12-06: "the whole game is hard and maybe just needs an easier level
 * and everything current gets upped one name"): a choice stored under the old names, read as the level of the same
 * strength under its new name. The old Rookie is now Pro, the old Pro (the engine exactly) All-Pro, and so on.
 */
export const LEGACY_DIFFICULTY_IDS: Readonly<Record<string, DifficultyId>> = { rookie: 'pro', pro: 'allPro', allPro: 'legend', legend: 'hallOfFame' };

/** The chosen level for each setting. */
export type DifficultySettings = Record<DifficultyAxis, DifficultyId>;

export interface DifficultyLevel {
  id: DifficultyId;
  /** Shown on the segmented choice. */
  label: string;
  /** One short line under the row while this level is chosen. */
  blurb: string;
}

/**
 * How hard each knob turns per step of edge to the defense. A knob at `k` multiplies the engine's setting by `1 + k·e`
 * for `e` steps of edge (or divides it, for the settings that shrink as the defense gets better); against the defense
 * (an easier level on your ball, or a harder one on theirs) the factor is the inverse, `1 / (1 + k·|e|)`, so one step
 * either way is the same size. 0 leaves that knob alone for this setting.
 */
export interface EdgeKnobs {
  /** Defenders see the offense move sooner: `defense.reactionDelayMs` shrinks. */
  reaction: number;
  /** Defenders break on the thrown ball sooner: `defense.ballBreak.underneathReactMs` and `deepReactMs` shrink. */
  ballBreak: number;
  /** Coverage sticks closer to its man or spot: `defense.trackGainPerS` grows. */
  tracking: number;
  /** Pass rushers get off blocks sooner: `line.shed.basePerS` and `growthPerS2` grow. */
  passRush: number;
  /** Throws scatter more (every passer, the same rule): `qb.accuracy.baseErrorYds` and `errorPerYd` grow. */
  throwScatter: number;
  /** Run defenders get off blocks sooner: `run.shed.basePerS` and `growthPerS2` grow. */
  runShed: number;
  /** Run defenders win the rep at the snap more often: `run.penetration.chance` grows. */
  penetration: number;
  /** Run blocks move defenders less: `run.push.baseYdsPerS` shrinks. */
  runPush: number;
  /** Linebackers and the secondary read run sooner: `run.lbReadMs` and `run.secondaryReadMs` shrink. */
  runRead: number;
  /** Tackles hold more often: `yac.tackle.chancePerTick` grows (never past `yac.tackle.maxChance`). */
  tackling: number;
}

export interface DifficultyConfig {
  /** Easiest to hardest, as the settings show them. */
  levels: readonly DifficultyLevel[];
  /** What a new player gets: Pro on both, half a step toward the offense (the old Rookie). */
  defaults: DifficultySettings;
  /** Steps of edge to the defense on your ball, per setting and level. All-Pro must stay 0 (the engine as it is). */
  steps: Record<DifficultyAxis, Record<DifficultyId, number>>;
  /**
   * Yards taken off a tackler's reach for your carrier on your ball, per setting and level (`body.collision.armYds`
   * with bodies on, else `yac.tackle.reachYds` when it is set): defenders have to get closer before they can try a
   * tackle. Only ever shortens it, only on your ball (defending, your tacklers keep their reach), never under
   * `minArmYds`. 0 = the engine's reach.
   */
  reach: Record<DifficultyAxis, Record<DifficultyId, number>>;
  /** The shortest arm the reach cut leaves a tackler, yd. */
  minArmYds: number;
  /**
   * How visible the pass target discs are per setting and level, 0-1 (1 = the full dot, 0 = none). The guide fades as the
   * passing game gets harder, so a player learns to read the defense without the dots at the top.
   */
  guide: Record<DifficultyAxis, Record<DifficultyId, number>>;
  /**
   * How fast and how hard their defense reads your habits (Smarter defense, ./next/ad_level.ts says what each number does): your runs by the
   * running level, your passes and who you throw to by the passing one. All-Pro must stay `AS_BUILT` (the defense as it is).
   */
  reads: Record<DifficultyAxis, Record<DifficultyId, ReadLevel>>;
  /** What one step does, per setting. */
  knobs: Record<DifficultyAxis, EdgeKnobs>;
  /** On their ball the edge flips to their offense, scaled by this (1 = the same size as on your ball). */
  defendScale: number;
  /** No knob is ever scaled below this fraction of the engine's setting. */
  minFactor: number;
}

/** `hard` stays near 1 at the top: at a full key a man on All-Pro already breaks on a throw in under a third of his usual time, and at 1.4 he needed none.
 * The same on both settings: what a level does to a read is the same thing on the ground and in the air. */
const READS: Record<DifficultyId, ReadLevel> = {
  rookie: { slow: 4, repeats: 2, hard: 0.2 },
  pro: { slow: 1.25, repeats: 1.25, hard: 0.75 },
  allPro: AS_BUILT,
  legend: { slow: 0.9, repeats: 0.75, hard: 1.1 },
  hallOfFame: { slow: 0.8, repeats: 0.75, hard: 1.2 },
};

export const DEFAULT_DIFFICULTY: DifficultyConfig = {
  levels: [
    { id: 'rookie', label: 'Rookie', blurb: 'Their defense is at its slowest. Learn the game.' },
    { id: 'pro', label: 'Pro', blurb: 'Their defense is a little slow. Room to learn.' },
    { id: 'allPro', label: 'All-Pro', blurb: 'The game as built. No edge either way.' },
    { id: 'legend', label: 'Legend', blurb: 'Their defense is quicker. Earn your yards.' },
    { id: 'hallOfFame', label: 'Hall of Fame', blurb: 'Their defense is at its quickest. Nothing comes free.' },
  ],
  defaults: { run: 'pro', pass: 'pro' },
  steps: {
    run: { rookie: -1, pro: -0.5, allPro: 0, legend: 1, hallOfFame: 2 },
    pass: { rookie: -1, pro: -0.5, allPro: 0, legend: 1, hallOfFame: 2 },
  },
  reach: {
    run: { rookie: 0.2, pro: 0, allPro: 0, legend: 0, hallOfFame: 0 },
    pass: { rookie: 0, pro: 0, allPro: 0, legend: 0, hallOfFame: 0 },
  },
  minArmYds: 0.3,
  guide: {
    run: { rookie: 1, pro: 0.75, allPro: 0.5, legend: 0.25, hallOfFame: 0 },
    pass: { rookie: 1, pro: 0.75, allPro: 0.5, legend: 0.25, hallOfFame: 0 },
  },
  reads: {
    run: READS,
    pass: READS,
  },
  knobs: {
    run: { reaction: 0.15, ballBreak: 0, tracking: 0.1, passRush: 0, throwScatter: 0, runShed: 0.35, penetration: 0.5, runPush: 0.2, runRead: 0.2, tackling: 0.05 },
    pass: { reaction: 0.2, ballBreak: 0.25, tracking: 0.2, passRush: 0.3, throwScatter: 0.2, runShed: 0, penetration: 0, runPush: 0, runRead: 0, tackling: 0.05 },
  },
  defendScale: 0.5,
  minFactor: 0.2,
};

/**
 * How visible a guide is at a level (`DEFAULT_DIFFICULTY.guide`): 1 at Rookie down to 0 at Hall of Fame. An unknown
 * level reads as 0 (no guide).
 */
export function guideOpacity(axis: DifficultyAxis, level: DifficultyId, d: DifficultyConfig = DEFAULT_DIFFICULTY): number {
  return d.guide[axis][level] ?? 0;
}

/** A level's name, as the settings show it. */
export const levelLabel = (id: DifficultyId, d: DifficultyConfig = DEFAULT_DIFFICULTY): string => d.levels.find((l) => l.id === id)?.label ?? id;

/** How their defense reads your runs and your passes at your levels. */
export const readsOf = (settings: DifficultySettings, d: DifficultyConfig = DEFAULT_DIFFICULTY): ReadLevels => ({ run: d.reads.run[settings.run] ?? AS_BUILT, pass: d.reads.pass[settings.pass] ?? AS_BUILT });

/** Whose ball it is on the snap: yours (`offense`) or theirs (you `defend`). */
export type DifficultySide = 'offense' | 'defense';

/** Which setting a snap uses: the kind of play the offense called (yours on your ball, theirs on theirs). */
export const axisOfPlay = (type: PlayDef['type']): DifficultyAxis => (type === 'run' ? 'run' : 'pass');

/** Steps of edge to the defense on this snap. */
export function edgeOf(settings: DifficultySettings, axis: DifficultyAxis, side: DifficultySide, d: DifficultyConfig = DEFAULT_DIFFICULTY): number {
  const steps = d.steps[axis][settings[axis]] ?? 0;
  return side === 'offense' ? steps : -steps * d.defendScale;
}

/**
 * The layer for one snap of a game against the AI: `nextPlay(..., [difficultyLayer(...)])`. Empty at All-Pro (and at any
 * zero edge with no reach cut), so the default changes nothing. Each knob scales the engine's own setting (`base` as resolved, before
 * the snap's call); knobs at 0 for this setting are left out of the layer.
 */
export function difficultyLayer(base: GameConfig, settings: DifficultySettings, axis: DifficultyAxis, side: DifficultySide, d: DifficultyConfig = DEFAULT_DIFFICULTY): DeepPartial<LayeredConfig> {
  const e = edgeOf(settings, axis, side, d);
  const cut = side === 'offense' ? Math.max(0, d.reach[axis][settings[axis]] ?? 0) : 0;
  if (e === 0 && cut === 0) return {};
  const k = d.knobs[axis];
  const b = resolveConfig(base);
  // A knob's factor: 1 + knob per step with the defense's edge, and the inverse against it (so Rookie undoes All-Pro
  // rather than overshooting), never below minFactor of the engine's own value.
  const grow = (knob: number) => Math.max(d.minFactor, e >= 0 ? 1 + knob * e : 1 / (1 - knob * e));
  const up = (v: number, knob: number) => v * grow(knob);
  const down = (v: number, knob: number) => v * Math.max(d.minFactor, 1 / grow(knob));
  const D = b.defense, L = b.line, R = b.run, Q = b.qb.accuracy, T = b.yac.tackle;
  const layer: DeepPartial<LayeredConfig> = {};
  const defense: DeepPartial<LayeredConfig['defense']> = {};
  const run: DeepPartial<LayeredConfig['run']> = {};
  if (k.reaction) defense.reactionDelayMs = Math.round(down(D.reactionDelayMs, k.reaction));
  if (k.tracking) defense.trackGainPerS = up(D.trackGainPerS, k.tracking);
  if (k.ballBreak) defense.ballBreak = { underneathReactMs: Math.round(down(D.ballBreak.underneathReactMs, k.ballBreak)), deepReactMs: Math.round(down(D.ballBreak.deepReactMs, k.ballBreak)) };
  if (k.passRush) layer.line = { shed: { basePerS: up(L.shed.basePerS, k.passRush), growthPerS2: up(L.shed.growthPerS2, k.passRush) } };
  if (k.throwScatter) layer.qb = { accuracy: { baseErrorYds: up(Q.baseErrorYds, k.throwScatter), errorPerYd: up(Q.errorPerYd, k.throwScatter) } };
  if (k.runShed) run.shed = { basePerS: up(R.shed.basePerS, k.runShed), growthPerS2: up(R.shed.growthPerS2, k.runShed) };
  if (k.penetration) run.penetration = { chance: Math.min(1, up(R.penetration.chance, k.penetration)) };
  if (k.runPush) run.push = { baseYdsPerS: down(R.push.baseYdsPerS, k.runPush) };
  if (k.runRead) {
    run.lbReadMs = Math.round(down(R.lbReadMs, k.runRead));
    run.secondaryReadMs = Math.round(down(R.secondaryReadMs, k.runRead));
  }
  if (k.tackling) layer.yac = { tackle: { chancePerTick: Math.min(T.maxChance, up(T.chancePerTick, k.tackling)) } };
  if (cut > 0) {
    const arm = b.body.collision.armYds;
    if (b.body.collision.enabled) layer.body = { collision: { armYds: Math.max(Math.min(arm, d.minArmYds), arm - cut) } };
    else if (T.reachYds !== null) layer.yac = { ...layer.yac, tackle: { ...layer.yac?.tackle, reachYds: Math.max(d.minArmYds, T.reachYds - cut) } };
  }
  if (Object.keys(defense).length) layer.defense = defense;
  if (Object.keys(run).length) layer.run = run;
  return layer;
}

/** The parts of a level a person can feel, as a share of the game as built: 0.15 is 15% more or sooner, −0.2 is 20% less or later. */
export interface LevelFeel {
  /** How much sooner defenders react. */
  react: number;
  /** How much faster defenders get off blocks: run blocks on the running setting, the pass rush on the passing one. */
  shed: number;
  /** How much further throws miss (0 on the running setting). */
  scatter: number;
  /** Yards off a tackler's reach. */
  arm: number;
}

/** What a level does on one side of the ball, read back from the layer a snap is played with (never written down twice). */
export function levelFeel(axis: DifficultyAxis, level: DifficultyId, side: DifficultySide, d: DifficultyConfig = DEFAULT_DIFFICULTY, base: GameConfig = DEFAULT_GAME_CONFIG): LevelFeel {
  const b = resolveConfig(base), l = difficultyLayer(base, { ...d.defaults, [axis]: level }, axis, side, d);
  const over = (now: number | undefined, was: number): number => (now === undefined || was === 0 ? 0 : now / was - 1);
  const shed = axis === 'run' ? over(l.run?.shed?.basePerS, b.run.shed.basePerS) : over(l.line?.shed?.basePerS, b.line.shed.basePerS);
  const reach = b.body.collision.enabled ? b.body.collision.armYds - (l.body?.collision?.armYds ?? b.body.collision.armYds) : 0;
  return {
    react: -over(l.defense?.reactionDelayMs, b.defense.reactionDelayMs), shed,
    scatter: over(l.qb?.accuracy?.baseErrorYds, b.qb.accuracy.baseErrorYds), arm: Math.round(reach * 100) / 100,
  };
}

/** A stored or typed value read back as settings: anything unknown falls back to the default for that setting. */
export function parseDifficulty(raw: unknown, d: DifficultyConfig = DEFAULT_DIFFICULTY): DifficultySettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pick = (axis: DifficultyAxis): DifficultyId => {
    const v = o[axis];
    return d.levels.some((l) => l.id === v) ? (v as DifficultyId) : d.defaults[axis];
  };
  return { run: pick('run'), pass: pick('pass') };
}

/** A choice stored under the old names (`LEGACY_DIFFICULTY_IDS`), read as the same strength under the new ones. */
export function migrateDifficulty(raw: unknown, d: DifficultyConfig = DEFAULT_DIFFICULTY): DifficultySettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const up = (v: unknown) => (typeof v === 'string' && Object.hasOwn(LEGACY_DIFFICULTY_IDS, v) ? LEGACY_DIFFICULTY_IDS[v] : undefined);
  return parseDifficulty({ run: up(o['run']), pass: up(o['pass']) }, d);
}
