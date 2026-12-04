/**
 * What a league sim worker does, as a pure message handler (src/client/league/sim.worker.ts is only the shell that
 * wires it to `onmessage`). Messages are plain data, so the structured clone between threads is the only boundary:
 * a worker plays exactly what `stepYear` would (`playJob`, `afterSeason`), and tests run this handler on cloned
 * messages to hold that.
 */
import type { DeepPartial, GameConfig } from '../../engine/src';
import type { LeagueSimConfig } from './config';
import type { YearLogPart } from './runner';
import { digestSeason, type LeagueDigestState, type SeasonDigest } from './store/digest';
import type { PlayerInfo } from './warehouse/lines';
import type { Flag } from './warehouse/rollup';
import type { GameResult } from './match';
import { playJob, type GameContext, type GameJob, type LeagueSeason } from './season';
import { afterSeason, type LeagueWorld } from './world';

export type SimRequest =
  /** What this year's games share; `key` names it, and every game says which context it was cut for. */
  | { type: 'context'; key: number; context: GameContext }
  | { type: 'game'; id: number; key: number; job: GameJob }
  /** The offseason after the last game: the next world. */
  | { type: 'offseason'; id: number; start: LeagueWorld; season: LeagueSeason; ruled: LeagueSimConfig; cfg: LeagueSimConfig }
  /** What the store keeps of a finished season (store/digest.ts), from its games' logs and player rows. */
  | { type: 'digest'; id: number; parts: YearLogPart[]; state: LeagueDigestState; season: number; rules: DeepPartial<GameConfig>; info: Record<string, PlayerInfo>; starred?: Flag[] };

export type SimReply =
  | { id: number; type: 'game'; result: GameResult }
  | { id: number; type: 'offseason'; world: LeagueWorld }
  | { id: number; type: 'digest'; digest: SeasonDigest }
  | { id: number; type: 'error'; message: string };

/** A season's digest from its parts (in any order: sorted by their place in the season), here or in a worker. */
export function digestOfParts(m: { parts: readonly YearLogPart[]; state: LeagueDigestState; season: number; rules: DeepPartial<GameConfig>; info: Record<string, PlayerInfo>; starred?: Flag[] }): SeasonDigest {
  const parts = [...m.parts].sort((a, b) => a.order - b.order);
  return digestSeason(parts.map((p) => p.log), m.state, { season: m.season, rules: m.rules, weeks: parts.flatMap((p) => p.rows ?? []), info: m.info, ...(m.starred ? { starred: m.starred } : {}) });
}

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
    if (m.type === 'digest') return { state: st, reply: { id: m.id, type: 'digest', digest: digestOfParts(m) } };
    return { state: st, reply: { id: m.id, type: 'offseason', world: afterSeason(m.start, m.season, m.ruled, m.cfg) } };
  } catch (e) {
    return { state: st, reply: { id: m.id, type: 'error', message: (e as Error).message } };
  }
}
