import type { ResolvedConfig } from '../config/game';
import { createLog, recordTick, type PlayLog, type ScheduledInput } from '../log/playLog';
import { createPlay, type PlaySetup } from './createPlay';
import type { PlayerInput } from './inputs';
import type { PlayState } from './state';
import { step } from './step';

export interface RunPlayOptions {
  config: ResolvedConfig;
  setup: PlaySetup;
  /** Inputs fixed in advance, by tick. */
  inputs?: ScheduledInput[];
  /** Inputs decided as the play unfolds (a bot reading the field); added after that tick's scheduled ones. */
  inputsAt?: (state: PlayState) => PlayerInput[];
  /** Stop after this many ticks even if unresolved. Defaults to the last scheduled tick + a full play (after-catch time included). */
  maxTicks?: number;
  /** Record every tick (default true). Off for batch runs that only need the result. */
  log?: boolean;
}

export interface RunPlayResult {
  state: PlayState;
  /** Header plus one record per tick (no tick records when `log` is off). Reactive inputs are recorded, so replays need only the log. */
  log: PlayLog;
}

/** Headless play: create, feed inputs, step until resolved. */
export function runPlay({ config, setup, inputs = [], inputsAt, maxTicks, log: logging = true }: RunPlayOptions): RunPlayResult {
  const byTick = new Map<number, PlayerInput[]>();
  for (const i of inputs) byTick.set(i.tick, [...(byTick.get(i.tick) ?? []), i.input]);
  const lastInputTick = inputs.reduce((m, i) => Math.max(m, i.tick), 0);
  const playMs = config.sim.maxPlayDurationMs + (config.yac.enabled ? config.yac.maxMs : 0);
  const limit = maxTicks ?? lastInputTick + Math.ceil(playMs / config.sim.tickMs) + 1;
  const log = createLog(setup, config);
  let state = createPlay(config, setup);
  while (state.phase !== 'resolved' && state.tick < limit) {
    const scheduled = byTick.get(state.tick) ?? [];
    const tickInputs = inputsAt ? [...scheduled, ...inputsAt(state)] : scheduled;
    state = step(state, tickInputs, config);
    if (logging) log.ticks.push(recordTick(state, tickInputs));
  }
  return { state, log };
}
