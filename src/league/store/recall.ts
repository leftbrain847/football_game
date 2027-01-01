/**
 * Recall any play (J, 2026-12-06: "We have the metadata required to recreate the roughly exact play yes? I'd like to be
 * able to do that for any play"; "recall must be the play exactly as it played out, down to the result of every
 * move"). One function, `recallPlay(parts, key)`: the snap's row from wherever the store still has it — the `keep`
 * chunk (graded and flagged plays, kept forever), else the season's `rows`, else the season re-simmed from its
 * `snapshot` up to that snap (exact, `regenerateUpTo`, with progress) — then replayed from the row (`replayPlay`),
 * every state of it, and checked against what was logged: the final state's `stateCheck` and each `fact_move` row's
 * move, defender, outcome and time. A replay that doesn't match says so (`exact: false`); it is never passed off as
 * the play. Pure but for the host's reads (async parts) and an optional `pause` between re-simmed games.
 */
import { MOVE_KINDS, type PlayState, type SimEvent } from '../../../engine/src';
import { COL, isKickRow, MCOL, MOVE_OUTCOMES, SLOTS, stateCheck, unpackWarehouse, type PackedWarehouse, type Warehouse } from '../playlog';
import { replayPlay, snapOf, type LoggedSnap } from '../replay';
import { pendingJobs, startYear, stepYear, yearLog, yearProgress, type YearJob } from '../runner';
import type { KeptPlays } from './digest';
import { checkEngine, configOfSnapshot, worldOfSnapshot, type SeasonSnapshot } from './season_log';
import type { KeptGrade } from '../warehouse/keep';

/** A play: its season and its row in that season's log (the index's row, the rollups' and flags' row). */
export interface PlayKey { season: number; row: number }
export const playKeyId = (k: PlayKey): string => `${k.season}:${k.row}`;

/** What the host reads for a season (null: the store doesn't have it). */
export interface RecallParts {
  keep(season: number): Promise<KeptPlays | null>;
  rows(season: number): Promise<Warehouse | PackedWarehouse | null>;
  snapshot(season: number): Promise<SeasonSnapshot | null>;
}

export interface RecallProgress { stage: 'keep' | 'rows' | 'regenerate' | 'replay'; share: number; week?: number; weeks?: number }

export interface RecallOptions {
  onProgress?: (p: RecallProgress) => void;
  /** Called between re-simmed games (a host yields to its page here); a rejection stops the recall. */
  pause?: () => Promise<void>;
  /** Replay a play logged under another engine (it won't match: `exact` says so). */
  allowOtherEngine?: boolean;
}

/** A logged move set beside the replay's: equal when the replay is the play. */
export interface RecalledMove { ms: number; move: string; carrier: string; defender: string | null; outcome: string }

export interface RecalledPlay {
  key: PlayKey;
  /** Where the row came from. */
  from: 'keep' | 'rows' | 'regenerated';
  /** A log holding the row (the keep chunk's few rows, the season's, or the re-simmed prefix) and its index there. */
  wh: Warehouse;
  row: number;
  /** Every state of the snap, from the first tick to the whistle, as it played. */
  states: PlayState[];
  /** Every event of the snap, in order. */
  events: SimEvent[];
  final: PlayState;
  /** The moves as logged and as replayed (the logged ones in order). */
  moves: { logged: RecalledMove[]; replayed: RecalledMove[] };
  /** The replay's final state matched the logged `stateCheck`, and every logged move matched its replay. */
  exact: boolean;
  /**
   * The snap as the engine takes it (config, setup, inputs by tick): a screen that steps the engine itself from
   * `createPlay(config, setup)` with these inputs plays exactly `states` (the 3D game screen's playback).
   */
  snap: LoggedSnap;
  /** Its grade, when the keep chunk has one. */
  grade: KeptGrade | null;
}

const asWh = (x: Warehouse | PackedWarehouse): Warehouse => ('plays' in x && Array.isArray(x.plays) ? (x as Warehouse) : unpackWarehouse(x as PackedWarehouse));

/**
 * Re-sim a season from its snapshot only as far as `row` (games are played in season order, so the log's first rows
 * are the season's): the same rows, byte for byte, as when it was first played. Refused under another engine.
 */
export async function regenerateUpTo(snap: SeasonSnapshot, row: number, o: RecallOptions = {}): Promise<Warehouse> {
  checkEngine(snap, o);
  let j: YearJob = startYear(worldOfSnapshot(snap), configOfSnapshot(snap), { log: true });
  const played = (x: YearJob): number => (x.logs ?? []).reduce((n, p) => n + p.log.plays.length, 0);
  while (pendingJobs(j).length && played(j) <= row) {
    j = stepYear(j);
    const p = yearProgress(j);
    o.onProgress?.({ stage: 'regenerate', share: p.share, week: p.week, weeks: p.weeks });
    if (o.pause) await o.pause();
  }
  const wh = yearLog(j);
  if (!wh || wh.plays.length <= row) throw new Error(`season ${snap.season} has no play ${row}`);
  return wh;
}

/** The moves logged for a row, with players by id. */
function loggedMoves(wh: Warehouse, i: number): RecalledMove[] {
  const ids: readonly string[] = SLOTS;
  return (wh.moves ?? []).filter((m) => m[MCOL.play] === i).map((m) => ({
    ms: m[MCOL.ms]!, move: MOVE_KINDS[m[MCOL.move]!] ?? '?', carrier: ids[m[MCOL.carrier]!] ?? '?',
    defender: m[MCOL.defender]! >= 0 ? ids[m[MCOL.defender]!] ?? '?' : null, outcome: MOVE_OUTCOMES[m[MCOL.outcome]!] ?? '?',
  }));
}


/** Replay row `i` of `wh` and hold it against its log. */
export function replayExact(wh: Warehouse, i: number, o: { allowOtherEngine?: boolean } = {}): Pick<RecalledPlay, 'states' | 'events' | 'final' | 'moves' | 'exact' | 'snap'> {
  const states: PlayState[] = [];
  const rep = replayPlay(wh, i, { observe: (s) => states.push(s), ...(o.allowOtherEngine ? { allowOtherEngine: true } : {}) });
  const replayed: RecalledMove[] = rep.events.filter((e): e is Extract<SimEvent, { type: 'move' }> => e.type === 'move')
    .map((m) => ({ ms: m.timeMs, move: m.move, carrier: m.carrierId, defender: m.defenderId, outcome: m.outcome }));
  const logged = loggedMoves(wh, i);
  const same = (a: RecalledMove, b: RecalledMove | undefined): boolean => !!b && a.ms === b.ms && a.move === b.move && a.carrier === b.carrier && a.defender === b.defender && a.outcome === b.outcome;
  const exact = stateCheck(rep.state) === wh.plays[i]![COL.check] && logged.every((m, k) => same(m, replayed[k]));
  return { states, events: rep.events, final: rep.state, moves: { logged, replayed }, exact, snap: snapOf(wh, i, o) };
}

/** Any play again, exactly: from the keep chunk, the season's rows, or a re-sim of its season from the snapshot. */
export async function recallPlay(parts: RecallParts, key: PlayKey, o: RecallOptions = {}): Promise<RecalledPlay> {
  o.onProgress?.({ stage: 'keep', share: 0 });
  const keep = await parts.keep(key.season);
  const grade = keep?.grades?.find((g) => g.row === key.row) ?? null;
  let found: { from: RecalledPlay['from']; wh: Warehouse; row: number } | null = null;
  const k = keep ? keep.rows.indexOf(key.row) : -1;
  if (keep && k >= 0) found = { from: 'keep', wh: unpackWarehouse(keep.plays), row: k };
  if (!found) {
    o.onProgress?.({ stage: 'rows', share: 0 });
    const rows = await parts.rows(key.season);
    if (rows) found = { from: 'rows', wh: asWh(rows), row: key.row };
  }
  if (!found) {
    const snap = await parts.snapshot(key.season);
    if (!snap) throw new Error(`season ${key.season}: no kept play, no rows and no snapshot to make it again`);
    found = { from: 'regenerated', wh: await regenerateUpTo(snap, key.row, o), row: key.row };
  }
  const r = found.wh.plays[found.row];
  if (!r) throw new Error(`season ${key.season} has no play ${key.row}`);
  if (isKickRow(r)) throw new Error(`play ${key.row} of ${key.season} is a kick: it has no snap to replay`);
  o.onProgress?.({ stage: 'replay', share: 1 });
  return { key, ...found, ...replayExact(found.wh, found.row, o), grade };
}
