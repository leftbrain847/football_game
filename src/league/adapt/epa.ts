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
  /** The prior: the engine's table. */
  table: EpaTable;
}

export const DEFAULT_EPA_CONFIG: EpaConfig = { distanceEdges: [3, 7], fieldStepYds: 10, priorSnaps: 40, touchdown: 6.95, safety: 2, table: DEFAULT_EPA_TABLE };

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
