/**
 * Run realism (J, 2026-12-06: a person's runs gained far too much once tackles read the angle; bring them back with
 * realistic defense, five knobs to tune by feel). Temporary UAT sliders: each is 0–2×, 1× the recommended strength,
 * and turns into an engine layer (`runRealismLayer`) that only `src/client/game/screen.ts` hands to a snap (logged
 * with the snap's layers, so replays hold). The engine's own defaults are all off; Sim drive, the league and every
 * AI-vs-AI sim never read this module (held by `test/game/difficulty_isolation.test.ts`).
 */
import type { DeepPartial, LayeredConfig } from '../../engine/src';

export const RUN_REALISM_KNOBS = ['breakdown', 'leverage', 'armTackle', 'turnCost', 'fatigue'] as const;
export type RunRealismKnob = (typeof RUN_REALISM_KNOBS)[number];
/** Slider values, 0–2 (× the recommended strength). */
export type RunRealismSettings = Record<RunRealismKnob, number>;

export interface RunRealismConfig {
  /** Each knob's engine strength at 1× (the recommended strength). */
  oneX: Record<RunRealismKnob, number>;
  /** A turn's cost in speed per radian at engine strength 1 (`sim.turnCost.perRad`). */
  turnPerRad: number;
  /** The slider's range and step. */
  min: number;
  max: number;
  step: number;
}

export const DEFAULT_RUN_REALISM: RunRealismConfig = {
  oneX: { breakdown: 1, leverage: 1, armTackle: 1, turnCost: 1, fatigue: 1 },
  turnPerRad: 0.15,
  min: 0,
  max: 2,
  step: 0.1,
};

/** The screen's default: 1× each. */
export const DEFAULT_RUN_REALISM_SETTINGS: RunRealismSettings = { breakdown: 1, leverage: 1, armTackle: 1, turnCost: 1, fatigue: 1 };

/** All five at 0: no layer at all (the engine as it is). */
export const RUN_REALISM_OFF: RunRealismSettings = { breakdown: 0, leverage: 0, armTackle: 0, turnCost: 0, fatigue: 0 };

/** A slider value held to the range (anything not a number: 1×). */
export function clampKnob(v: unknown, c: RunRealismConfig = DEFAULT_RUN_REALISM): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(c.min, Math.min(c.max, v)) : 1;
}

/** The engine layer for the sliders: only the knobs above 0 are written, so all at 0 is an empty layer. */
export function runRealismLayer(s: RunRealismSettings, c: RunRealismConfig = DEFAULT_RUN_REALISM): DeepPartial<LayeredConfig> {
  const k = (n: RunRealismKnob): number => clampKnob(s[n], c) * c.oneX[n];
  const layer: DeepPartial<LayeredConfig> = {};
  const defense: DeepPartial<LayeredConfig['defense']> = {};
  const sim: DeepPartial<LayeredConfig['sim']> = {};
  if (k('breakdown') > 0) defense.breakdown = { strength: k('breakdown') };
  if (k('leverage') > 0) defense.pursuit = { leverage: { strength: k('leverage') } };
  if (k('turnCost') > 0) sim.turnCost = { enabled: true, perRad: c.turnPerRad * k('turnCost') };
  if (k('fatigue') > 0) sim.fatigue = { strength: k('fatigue') };
  if (Object.keys(defense).length) layer.defense = defense;
  if (Object.keys(sim).length) layer.sim = sim;
  if (k('armTackle') > 0) layer.yac = { armTackle: { strength: k('armTackle') } };
  return layer;
}
