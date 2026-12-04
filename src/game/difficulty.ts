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
import { resolveConfig, type DeepPartial, type GameConfig, type LayeredConfig, type MoveWindow, type PlayDef } from '../../engine/src';

/** The two settings. */
export type DifficultyAxis = 'run' | 'pass';
export const DIFFICULTY_AXES: readonly DifficultyAxis[] = ['run', 'pass'];

export type DifficultyId = 'rookie' | 'pro' | 'allPro' | 'legend';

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
  /**
   * The carrier's move timing is looser on the easier levels only: against the defense (Rookie) every move window
   * (`moves.moves.*.window`) widens about its middle, its slack with it, so an early or late flick still lands; Pro and
   * harder keep the engine's windows (J, 2026-12-04: "Rookie wider, Pro as today"). The cue and the coaching notes read
   * the same windows, so they say early or late against the widened one.
   */
  moveWindow: number;
}

export interface DifficultyConfig {
  /** Easiest to hardest, as the settings show them. */
  levels: readonly DifficultyLevel[];
  /** What a new player gets: Pro on both, which is the engine exactly as it plays without difficulty. */
  defaults: DifficultySettings;
  /** Steps of edge to the defense on your ball, per setting and level. Pro must stay 0 (the engine as it is). */
  steps: Record<DifficultyAxis, Record<DifficultyId, number>>;
  /** What one step does, per setting. */
  knobs: Record<DifficultyAxis, EdgeKnobs>;
  /** On their ball the edge flips to their offense, scaled by this (1 = the same size as on your ball). */
  defendScale: number;
  /** No knob is ever scaled below this fraction of the engine's setting. */
  minFactor: number;
}

export const DEFAULT_DIFFICULTY: DifficultyConfig = {
  levels: [
    { id: 'rookie', label: 'Rookie', blurb: 'The defense is a step slow. Room to learn.' },
    { id: 'pro', label: 'Pro', blurb: 'The game as built. Even on both sides.' },
    { id: 'allPro', label: 'All-Pro', blurb: 'Sharper reads and surer tackles. Earn your yards.' },
    { id: 'legend', label: 'Legend', blurb: 'Every window closes fast. Nothing comes free.' },
  ],
  defaults: { run: 'pro', pass: 'pro' },
  steps: {
    run: { rookie: -0.5, pro: 0, allPro: 1, legend: 2 },
    pass: { rookie: -0.5, pro: 0, allPro: 1, legend: 2 },
  },
  knobs: {
    // moveWindow 0.8 on the run: Rookie (−0.5 steps) has every move window 1.4× as wide; Pro and harder as built.
    run: { reaction: 0.15, ballBreak: 0, tracking: 0.1, passRush: 0, throwScatter: 0, runShed: 0.35, penetration: 0.5, runPush: 0.2, runRead: 0.2, tackling: 0.05, moveWindow: 0.8 },
    pass: { reaction: 0.2, ballBreak: 0.25, tracking: 0.2, passRush: 0.3, throwScatter: 0.2, runShed: 0, penetration: 0, runPush: 0, runRead: 0, tackling: 0.05, moveWindow: 0 },
  },
  defendScale: 0.5,
  minFactor: 0.2,
};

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
 * The layer for one snap of a game against the AI: `nextPlay(..., [difficultyLayer(...)])`. Empty at Pro (and at any
 * zero edge), so the default changes nothing. Each knob scales the engine's own setting (`base` as resolved, before
 * the snap's call); knobs at 0 for this setting are left out of the layer.
 */
export function difficultyLayer(base: GameConfig, settings: DifficultySettings, axis: DifficultyAxis, side: DifficultySide, d: DifficultyConfig = DEFAULT_DIFFICULTY): DeepPartial<LayeredConfig> {
  const e = edgeOf(settings, axis, side, d);
  if (e === 0) return {};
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
  if (k.moveWindow && e < 0) {
    const f = Math.max(d.minFactor, 1 / grow(k.moveWindow));
    const moves: Record<string, { window: MoveWindow }> = {};
    for (const [id, spec] of Object.entries(b.moves.moves)) if (spec.window) moves[id] = { window: scaleWindow(spec.window, f) };
    layer.moves = { moves } as DeepPartial<LayeredConfig['moves']>;
  }
  if (Object.keys(defense).length) layer.defense = defense;
  if (Object.keys(run).length) layer.run = run;
  return layer;
}

/** A move window `f` times as wide about its middle (never before contact at 0 ms), its slack `f` times too. */
export function scaleWindow(w: MoveWindow, f: number): MoveWindow {
  const mid = (w.fromMs + w.toMs) / 2, half = ((w.toMs - w.fromMs) / 2) * f;
  return { fromMs: Math.max(0, Math.round(mid - half)), toMs: Math.round(mid + half), slackMs: Math.round(w.slackMs * f) };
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
