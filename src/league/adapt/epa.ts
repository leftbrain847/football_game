/**
 * Expected points, learned from the league's own film. Every snap is a sample: its situation (down, distance, field
 * position) and the next score after it (+ for the offense, − for the other team, 0 if the half ends first). The
 * model starts at the engine's expected-points table and is refit from each season's snaps, so when the rules change
 * (three downs, a longer field) what a situation is worth changes with them. A snap's EPA is EP after minus EP before.
 * Pure.
 */
import { DEFAULT_EPA_TABLE, expectedPoints, yardageBand, type EpaTable, type GameConfig } from '../../../engine/src';

export interface EpaConfig {
  /** Distance buckets (yards to gain, upper bounds) and field-position bucket width (yards to goal). */
  distanceEdges: number[];
  fieldStepYds: number;
  /** Snaps of prior (the engine table) a fitted situation starts with. */
  priorSnaps: number;
  /** What a touchdown is worth to the snap that scored it (six plus the try), and a safety against it. */
  touchdown: number;
  safety: number;
  /**
   * The scoreboard points `touchdown` and `safety` above already count (the standard game's six and two). `rulePoints`
   * takes them off each side of its comparison, so a rule that turns a play into a score isn't counted twice.
   */
  counted: { touchdown: number; safety: number };
  /**
   * Add `rulePoints` to a snap's EPA when the league has house rules. Off until its re-pin: a league simmed with a
   * points rule learns differently with it on, which moves the pinned adaptive games (test/league/stepper.test.ts),
   * and a pin moves only with J's OK (docs/decisions/goldens.md). `GameSimConfig.rulePoints` overrides it for a game.
   */
  rulePoints: boolean;
  /** The prior: the engine's table. */
  table: EpaTable;
}

export const DEFAULT_EPA_CONFIG: EpaConfig = { distanceEdges: [3, 7], fieldStepYds: 10, priorSnaps: 40, touchdown: 6.95, safety: 2, counted: { touchdown: 6, safety: 2 }, rulePoints: false, table: DEFAULT_EPA_TABLE };

/** Fitted expected points: `[samples, sum of next-score points]` per situation key. */
export type EpModel = Record<string, [number, number]>;

export interface Spot { down: number; distance: number; yardsToGoal: number }

const bucket = (v: number, edges: readonly number[]): number => { const i = edges.findIndex((e) => v <= e); return i === -1 ? edges.length : i; };

/** The situation key EP is fitted on. */
export const epKey = (s: Spot, cfg: EpaConfig = DEFAULT_EPA_CONFIG): string =>
  `${s.down}|${bucket(s.distance, cfg.distanceEdges)}|${Math.max(0, Math.floor((s.yardsToGoal - 1) / cfg.fieldStepYds))}`;

/** Expected points for the offense at a spot: the fitted value, shrunk toward the engine table. */
export function epAt(model: EpModel, s: Spot, cfg: EpaConfig = DEFAULT_EPA_CONFIG): number {
  const prior = expectedPoints(cfg.table, s.down, s.distance, s.yardsToGoal);
  const m = model[epKey(s, cfg)];
  return m ? (m[1] + cfg.priorSnaps * prior) / (m[0] + cfg.priorSnaps) : prior;
}

/**
 * One snap's EPA. `after` is the next spot and whether the same team still has the ball (a turnover, on downs or
 * otherwise, hands the other team its EP, so it counts against).
 */
export function snapEpa(model: EpModel, before: Spot, outcome: string, after: Spot & { sameOffense: boolean }, cfg: EpaConfig = DEFAULT_EPA_CONFIG): number {
  const ep0 = epAt(model, before, cfg);
  if (outcome === 'touchdown') return cfg.touchdown - ep0;
  if (outcome === 'safety') return -cfg.safety - ep0;
  const ep1 = epAt(model, after, cfg);
  return (after.sameOffense ? ep1 : -ep1) - ep0;
}

/**
 * The points a house rule put on the scoreboard for this snap, to its offense (a rule for the defense counts
 * against). `after` is the series as the game ruled the snap; `plain` is the same snap applied with no house rules.
 * Each side's points beyond what its outcome is already worth to `snapEpa` (a touchdown, a safety) are compared, so
 * a rule that only changes the ruling (a catch called incomplete) adds nothing here: `snapEpa` reads the ruled
 * outcome. A return score by the defense is in both and cancels. Standard rules: the caller skips this (0).
 */
export function rulePoints(
  before: readonly [number, number],
  after: { score: readonly [number, number]; outcome: string },
  plain: { score: readonly [number, number]; outcome: string },
  offense: 0 | 1,
  cfg: EpaConfig = DEFAULT_EPA_CONFIG,
): number {
  const other = offense === 0 ? 1 : 0;
  const beyond = (x: { score: readonly [number, number]; outcome: string }): number =>
    x.score[offense] - before[offense] - (x.score[other] - before[other])
    - (x.outcome === 'touchdown' ? cfg.counted.touchdown : x.outcome === 'safety' ? -cfg.counted.safety : 0);
  return beyond(after) - beyond(plain);
}

/** The situation a caller plans for: early or late downs × short, medium or long to go (e.g. `late-long`, third and long). */
export function situationOf(s: Pick<Spot, 'down' | 'distance'>, base: GameConfig): string {
  const late = s.down >= Math.max(2, base.sport.series.downsPerSeries - 1);
  return `${late ? 'late' : 'early'}-${yardageBand(s.distance, base)}`;
}

/** Next season's model: this one faded by `keep`, plus the season's samples. */
export function refitEp(model: EpModel, samples: EpModel, keep: number): EpModel {
  const out: EpModel = {};
  for (const [k, v] of Object.entries(model)) if (v[0] * keep >= 1) out[k] = [v[0] * keep, v[1] * keep];
  for (const [k, v] of Object.entries(samples)) { const o = out[k] ?? [0, 0]; out[k] = [o[0] + v[0], o[1] + v[1]]; }
  return out;
}
