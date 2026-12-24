/**
 * Next gameplay, lane MQ: runs designed for the quarterback (`config.next.mq.designed`): the draw (he drops, the line
 * pass-sets, he goes) and the sneak (from under center, straight behind the middle). They are kept out of
 * `plays.entries`, so nothing that reads the book changes; the game screen asks for them (`qbPlays`).
 */
import type { ResolvedConfig } from '../../config/game';
import { DEFAULT_NEXT_MQ, type MqRunDef } from '../../config/next/mq';
import type { RunCallDef } from '../../config/plays';
import type { RunPlayDef } from '../../config/run';
import type { PlayCall, PlayState, Stone } from '../state';

const defs = (config: ResolvedConfig): readonly MqRunDef[] => (config.next.mq.enabled && config.next.mq.designed.enabled ? config.next.mq.designed.runs : []);

/** The quarterback's plays on offer now (none with the feature off). */
export const qbPlays = (config: ResolvedConfig): RunCallDef[] => defs(config).map((r) => ({ id: r.id, label: r.label, type: 'run', runId: r.id, side: 'strong' }));

/** Whether this is the id of one of the quarterback's plays, on offer now or not. */
export const isQbPlay = (playId: string): boolean => DEFAULT_NEXT_MQ.designed.runs.some((r) => r.id === playId);

/** One of the quarterback's runs by id, else undefined. */
export const qbRunOf = (config: ResolvedConfig, runId: string): MqRunDef | undefined => defs(config).find((r) => r.id === runId);

/** A run's design by id: the book's, or the quarterback's. */
export const anyRunOf = (config: ResolvedConfig, runId: string): RunPlayDef | undefined => config.run.plays.find((p) => p.id === runId) ?? qbRunOf(config, runId);

/** The quarterback, if this call is one of his runs. */
export function qbRunner(state: Pick<PlayState, 'disks' | 'call'>, config: ResolvedConfig): Stone | null {
  if (state.call.type !== 'run' || !qbRunOf(config, state.call.runId)) return null;
  return state.disks.find((d) => d.side === 'offense' && d.role === 'QB') ?? null;
}

/** Hook for the line-up, once a play is called: a sneak brings him up under center; any other call puts him back if one had. */
export function lineUpUnder(state: PlayState, call: PlayCall, config: ResolvedConfig): PlayState {
  const under = call.type === 'run' ? qbRunOf(config, call.runId)?.underYds : undefined;
  const qb = state.disks.find((d) => d.side === 'offense' && d.role === 'QB');
  if (!qb || (under === undefined && !state.mqFrom)) return state;
  const from = state.mqFrom ?? qb.pos, pos = under === undefined ? from : { x: state.spotX, y: state.losY - under };
  const { mqFrom: _was, ...rest } = state;
  void _was;
  return { ...rest, ...(under === undefined ? {} : { mqFrom: from }), disks: state.disks.map((d) => (d.id === qb.id ? { ...d, pos, home: pos } : d)) };
}

/** Hook for the tackle: how much further the pile falls on a sneak (0 for anyone else, or once he is through). */
export function pilePush(state: PlayState, carrier: Stone, config: ResolvedConfig): number {
  const P = config.next.mq.designed.push, past = carrier.pos.y - state.losY;
  if (state.call.type !== 'run' || carrier.role !== 'QB' || past < -P.fromYds || past > P.toYds || Math.abs(carrier.pos.x - state.spotX) > P.besideYds) return 0;
  return qbRunOf(config, state.call.runId)?.pushYds ?? 0;
}
