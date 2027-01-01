/**
 * What a league sim worker does, as a pure message handler (src/client/league/sim.worker.ts is only the shell that
 * wires it to `onmessage`). Messages are plain data, so the structured clone between threads is the only boundary:
 * a worker plays exactly what `stepYear` would (`playJob`, `afterSeason`), and tests run this handler on cloned
 * messages to hold that.
 */
import type { DeepPartial, GameConfig } from '../../engine/src';
import type { LeagueSimConfig } from './config';
import type { EpModel } from './adapt/epa';
import { playBootstrapGame, type BootJob } from './ep_bootstrap';
import { practiceGame, type PracticeJob, type PracticeSnap } from './trait_practice';
import type { YearLogPart } from './runner';
import { digestSeason, type LeagueDigestState, type SeasonDigest } from './store/digest';
import type { PlayerInfo } from './warehouse/lines';
import type { Flag } from './warehouse/rollup';
import type { GradePeople } from './warehouse/grade';
import type { GameResult } from './match';
import { playJob, type GameContext, type GameJob, type LeagueSeason } from './season';
import { afterSeason, practiceAhead, summerBench, type LeagueWorld, type SummerPiece, type SummerTask } from './world';
import type { TeamId } from '../franchise/types';
import type { DraftPick } from '../franchise/draft';
import type { SummerCalls } from './cap';

export type SimRequest =
  /** What this year's games share; `key` names it, and every game says which context it was cut for. */
  | { type: 'context'; key: number; context: GameContext }
  /**
   * The context `from` with some of its fields replaced (a week's film and decision records: `withFilm`), under `key`:
   * what changes each week, without sending the franchise again. The same context as sending it whole.
   */
  | { type: 'contextPatch'; key: number; from: number; patch: Partial<GameContext> }
  | { type: 'game'; id: number; key: number; job: GameJob }
  /** One practice game of a season's expected-points bootstrap (./ep_bootstrap.ts), on the context's franchise and game. */
  | { type: 'bootstrap'; id: number; key: number; job: BootJob }
  /** One game of the teams' practice under a rule or physics change (./trait_practice.ts), on the context. */
  | { type: 'teamPractice'; id: number; key: number; job: PracticeJob }
  /** The offseason after the last game: the next world. */
  | { type: 'offseason'; id: number; start: LeagueWorld; season: LeagueSeason; ruled: LeagueSimConfig; cfg: LeagueSimConfig; practice?: [string, number][]; shared?: number; draft?: DraftPick[]; summer?: SummerCalls; team?: TeamId }
  /** Practice scores for some staffs' offseason, ahead of it (`practiceAhead`): each worker a share of the teams. */
  | { type: 'practice'; id: number; start: LeagueWorld; season: LeagueSeason; ruled: LeagueSimConfig; cfg: LeagueSimConfig; teams: TeamId[]; draft?: DraftPick[]; summer?: SummerCalls }
  /** The offseason shared out (`shareSummer`, ./runner.ts): what every piece of it is about, to each worker once, then pieces of it; the `offseason` after them names it (`shared`), and the worker goes on from what it has laid out. */
  | { type: 'summer'; key: number; start: LeagueWorld; season: LeagueSeason; ruled: LeagueSimConfig; cfg: LeagueSimConfig; draft?: DraftPick[]; summer?: SummerCalls; team?: TeamId }
  | { type: 'summerTask'; id: number; key: number; task: SummerTask }
  /** What the store keeps of a finished season (store/digest.ts), from its games' logs and player rows. */
  | { type: 'digest'; id: number; parts: YearLogPart[]; state: LeagueDigestState; season: number; rules: DeepPartial<GameConfig>; info: Record<string, PlayerInfo>; starred?: Flag[]; people?: GradePeople };

export type SimReply =
  | { id: number; type: 'game'; result: GameResult }
  | { id: number; type: 'bootstrap'; ep: EpModel }
  | { id: number; type: 'teamPractice'; snaps: PracticeSnap[] }
  | { id: number; type: 'offseason'; world: LeagueWorld }
  | { id: number; type: 'practice'; entries: [string, number][] }
  | { id: number; type: 'summerTask'; piece: SummerPiece }
  | { id: number; type: 'digest'; digest: SeasonDigest }
  | { id: number; type: 'error'; message: string };

/** A season's digest from its parts (in any order: sorted by their place in the season), here or in a worker. */
export function digestOfParts(m: { parts: readonly YearLogPart[]; state: LeagueDigestState; season: number; rules: DeepPartial<GameConfig>; info: Record<string, PlayerInfo>; starred?: Flag[]; people?: GradePeople }): SeasonDigest {
  const parts = [...m.parts].sort((a, b) => a.order - b.order);
  return digestSeason(parts.map((p) => p.log), m.state, { season: m.season, rules: m.rules, weeks: parts.flatMap((p) => p.rows ?? []), info: m.info, ...(m.starred ? { starred: m.starred } : {}), ...(m.people ? { people: m.people } : {}) });
}

/** A worker's memory between messages: the year's context, and the summer being shared out, until the next context. */
export interface SimWorkerState { key: number; context: GameContext | null; summer?: { key: number; bench: ReturnType<typeof summerBench> } }

export const newSimWorker = (): SimWorkerState => ({ key: -1, context: null });

/** Handle one message: the new state, and the reply (none for a context). */
export function handleSim(st: SimWorkerState, m: SimRequest): { state: SimWorkerState; reply: SimReply | null } {
  if (m.type === 'context') return { state: { key: m.key, context: m.context }, reply: null };
  if (m.type === 'contextPatch') {
    // A patch on a context this worker doesn't have leaves it with none: the next game for it is refused (below).
    if (!st.context || st.key !== m.from) return { state: { key: -1, context: null }, reply: null };
    return { state: { key: m.key, context: { ...st.context, ...m.patch } }, reply: null };
  }
  if (m.type === 'summer') return { state: { ...st, summer: { key: m.key, bench: summerBench(m.start, m.season, m.ruled, m.cfg, { ...(m.draft ? { draft: m.draft } : {}), ...(m.summer ? { summer: m.summer } : {}), ...(m.team ? { team: m.team } : {}) }) } }, reply: null };
  try {
    if (m.type === 'summerTask') {
      if (st.summer?.key !== m.key) throw new Error(`work on summer ${m.key}, but this worker has ${st.summer?.key ?? 'none'}`);
      return { state: st, reply: { id: m.id, type: 'summerTask', piece: st.summer.bench.does(m.task) } };
    }
    if (m.type === 'game' || m.type === 'bootstrap' || m.type === 'teamPractice') {
      if (!st.context || st.key !== m.key) throw new Error(`game ${m.id} for context ${m.key}, but this worker has ${st.key}`);
      if (m.type === 'bootstrap') return { state: st, reply: { id: m.id, type: 'bootstrap', ep: playBootstrapGame(st.context.franchise, st.context.game, m.job) } };
      if (m.type === 'teamPractice') return { state: st, reply: { id: m.id, type: 'teamPractice', snaps: [...practiceGame(st.context, m.job)] } };
      return { state: st, reply: { id: m.id, type: 'game', result: playJob(st.context, m.job) } };
    }
    if (m.type === 'digest') return { state: st, reply: { id: m.id, type: 'digest', digest: digestOfParts(m) } };
    if (m.type === 'practice') return { state: st, reply: { id: m.id, type: 'practice', entries: practiceAhead(m.start, m.season, m.ruled, m.teams, m.cfg, undefined, undefined, m.draft, m.summer) } };
    const { summer, ...rest } = st;
    if (summer && summer.key === m.shared) return { state: rest, reply: { id: m.id, type: 'offseason', world: summer.bench.end(m.practice) } };
    return { state: st, reply: { id: m.id, type: 'offseason', world: afterSeason(m.start, m.season, m.ruled, m.cfg, undefined, undefined, { ...(m.practice ? { practice: m.practice } : {}), ...(m.draft ? { draft: m.draft } : {}), ...(m.summer ? { summer: m.summer } : {}), ...(m.team ? { team: m.team } : {}) }) } };
  } catch (e) {
    return { state: st, reply: { id: m.id, type: 'error', message: (e as Error).message } };
  }
}
