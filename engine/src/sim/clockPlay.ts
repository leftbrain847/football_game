/**
 * The kneel and the spike: a snap for the clock. The passer lines up under center, takes the snap and either goes to a
 * knee (a run of his, spotted where he knelt; the clock runs on) or throws the ball into the ground (an incomplete pass;
 * the clock stops). Nobody contests either one, so nobody moves, no roll is spent and nothing can be fumbled. The chains
 * and the clock treat it like any play: a down is used, a kneel on the last one turns the ball over, and a kneel in his
 * own end zone is a safety.
 */
import type { ClockPlayKind } from '../config/clockPlays';
import type { LayeredConfig, ResolvedConfig } from '../config/game';
import type { DeepPartial } from '../math/merge';
import type { PlayerInput } from './inputs';
import { endPlay } from './endPlay';
import { observe } from './observe';
import { passerOf, type PlayState } from './state';

/** The layer for one such snap, after every other, and its play id (what a log and the box know it by). */
export function clockPlaySnap(kind: ClockPlayKind, config: ResolvedConfig): { playId: ClockPlayKind; layer: DeepPartial<LayeredConfig> } {
  return { playId: kind, layer: { clockPlays: { call: kind }, formation: { qbSpot: null, qbDepthYds: config.clockPlays.depthYds } } };
}

/** The call on the play as it lines up: a kneel is his run, a spike his pass. Untouched on an ordinary snap. */
export function lineUpClockPlay(state: PlayState, config: ResolvedConfig): PlayState {
  const kind = config.clockPlays.call;
  if (!kind) return state;
  return { ...state, playId: kind, call: kind === 'kneel' ? { type: 'run', runId: kind, dir: 1 } : { type: 'pass' } };
}

/** One tick of it: wait for the snap, then for the whistle. Every other input is ignored. */
export function clockPlayTick(state: PlayState, inputs: readonly PlayerInput[], kind: ClockPlayKind, config: ResolvedConfig): PlayState {
  let s: PlayState = { ...state, tick: state.tick + 1, timeMs: state.timeMs + config.sim.tickMs };
  if (s.phase === 'presnap') {
    if (inputs.some((i) => i.type === 'snap')) s = { ...s, phase: 'live', snapTimeMs: s.timeMs, events: [...s.events, { type: 'snap', timeMs: s.timeMs }] };
    return observe(s, config);
  }
  if (s.timeMs - (s.snapTimeMs ?? s.timeMs) < config.clockPlays.whistleMs[kind]) return observe(s, config);
  const qb = passerOf(s)!;
  if (kind === 'spike') return endPlay({ ...s, events: [...s.events, { type: 'spike', qbId: qb.id, timeMs: s.timeMs }] }, 'noContest', 'spike', config);
  const yards = qb.pos.y - s.losY;
  return endPlay({ ...s, events: [...s.events, { type: 'kneel', qbId: qb.id, timeMs: s.timeMs, yards }] }, 'run', 'kneel', config, { yards, winnerId: qb.id });
}
