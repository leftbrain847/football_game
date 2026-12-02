import type { ResolvedConfig } from '../config/game';
import type { QbDecision } from '../policies/qbPolicy';
import type { PlaySetup } from '../sim/createPlay';
import type { PlayerInput } from '../sim/inputs';
import type { BallState, Phase, PlayResult, PlayState, SimEvent } from '../sim/state';

export const PLAY_LOG_VERSION = 1;

export interface PlayLogHeader {
  type: 'header';
  version: number;
  setup: PlaySetup;
  /** The resolved config the play ran with. */
  config: ResolvedConfig;
}

export interface DiskSample {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** One engine tick: the inputs fed in and the state that came out. */
export interface TickRecord {
  type: 'tick';
  tick: number;
  timeMs: number;
  phase: Phase;
  inputs: PlayerInput[];
  disks: DiskSample[];
  ball: BallState;
  qbScores: Record<string, number>;
  decision: QbDecision | null;
  result: PlayResult | null;
  /** Outcome events emitted this tick. */
  events: SimEvent[];
}

export interface PlayLog {
  header: PlayLogHeader;
  ticks: TickRecord[];
}

export function createLog(setup: PlaySetup, config: ResolvedConfig): PlayLog {
  return { header: { type: 'header', version: PLAY_LOG_VERSION, setup, config }, ticks: [] };
}

/** Snapshot `state` (the result of stepping with `inputs`). */
export function recordTick(state: PlayState, inputs: PlayerInput[]): TickRecord {
  return {
    type: 'tick',
    tick: state.tick,
    timeMs: state.timeMs,
    phase: state.phase,
    inputs,
    disks: state.disks.map((d) => ({ id: d.id, x: d.pos.x, y: d.pos.y, vx: d.vel.x, vy: d.vel.y })),
    ball: state.ball,
    qbScores: state.qb.scores,
    decision: state.qb.decision,
    result: state.result,
    events: state.events,
  };
}

/** Header line, then one line per tick. */
export function toJsonl(log: PlayLog): string {
  return [log.header, ...log.ticks].map((line) => JSON.stringify(line)).join('\n') + '\n';
}

/** Parse `toJsonl` output. Throws on a missing header or unknown line type. */
export function fromJsonl(text: string): PlayLog {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  const [first, ...rest] = lines.map((l) => JSON.parse(l) as PlayLogHeader | TickRecord);
  if (!first || first.type !== 'header') throw new Error('PlayLog JSONL must start with a header line');
  const ticks = rest.map((r) => {
    if (r.type !== 'tick') throw new Error(`Unexpected PlayLog line type "${r.type}"`);
    return r;
  });
  return { header: first, ticks };
}

/** The recorded inputs, indexed by the tick they were fed into (for replays). */
export function inputsFromLog(log: PlayLog): ScheduledInput[] {
  return log.ticks.flatMap((t) => t.inputs.map((input) => ({ tick: t.tick - 1, input })));
}

/** An input fed to `step` when `state.tick === tick`. */
export interface ScheduledInput {
  tick: number;
  input: PlayerInput;
}
