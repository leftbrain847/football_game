/**
 * What a league sim worker does, as a pure message handler (src/client/league/sim.worker.ts is only the shell that
 * wires it to `onmessage`). Messages are plain data, so the structured clone between threads is the only boundary:
 * a worker plays exactly what `stepYear` would (`playJob`, `afterSeason`), and tests run this handler on cloned
 * messages to hold that.
 */
import type { LeagueSimConfig } from './config';
import type { GameResult } from './match';
import { playJob, type GameContext, type GameJob, type LeagueSeason } from './season';
import { afterSeason, type LeagueWorld } from './world';

export type SimRequest =
  /** What this year's games share; `key` names it, and every game says which context it was cut for. */
  | { type: 'context'; key: number; context: GameContext }
  | { type: 'game'; id: number; key: number; job: GameJob }
  /** The offseason after the last game: the next world. */
  | { type: 'offseason'; id: number; start: LeagueWorld; season: LeagueSeason; ruled: LeagueSimConfig; cfg: LeagueSimConfig };

export type SimReply =
  | { id: number; type: 'game'; result: GameResult }
  | { id: number; type: 'offseason'; world: LeagueWorld }
  | { id: number; type: 'error'; message: string };

/** A worker's memory between messages: the year's context. */
export interface SimWorkerState { key: number; context: GameContext | null }

export const newSimWorker = (): SimWorkerState => ({ key: -1, context: null });

/** Handle one message: the new state, and the reply (none for a context). */
export function handleSim(st: SimWorkerState, m: SimRequest): { state: SimWorkerState; reply: SimReply | null } {
  if (m.type === 'context') return { state: { key: m.key, context: m.context }, reply: null };
  try {
    if (m.type === 'game') {
      if (!st.context || st.key !== m.key) throw new Error(`game ${m.id} for context ${m.key}, but this worker has ${st.key}`);
      return { state: st, reply: { id: m.id, type: 'game', result: playJob(st.context, m.job) } };
    }
    return { state: st, reply: { id: m.id, type: 'offseason', world: afterSeason(m.start, m.season, m.ruled, m.cfg) } };
  } catch (e) {
    return { state: st, reply: { id: m.id, type: 'error', message: (e as Error).message } };
  }
}
