/**
 * A play's record for its page, read from the plays store along the file's lineage: the calls it faced from the
 * newest seasons' indexes, and who its throws went to from the newest seasons' rows still on this device. The
 * counting is pure (src/league/playrecord.ts); this file only loads the parts. Null when the store has nothing.
 */
import { callsFaced, PLAY_RECORD, programKey, targetsOf, type Warehouse } from '../../league';
import type { PlayProgram } from '../../league/adapt/program';
import { lineageOf } from '../../league/store/chunks';
import type { SeasonIndex } from '../../league/warehouse';
import type { FranchiseState } from '../../franchise';
import { storeParts } from '../plays/source';
import { playsStore } from '../plays/store';
import type { PlayRecordView } from './playview';

export async function loadPlayRecord(state: FranchiseState, play: PlayProgram | string): Promise<PlayRecordView | null> {
  const sp = await storeParts(await playsStore(), lineageOf(state));
  if (!sp.rollups.length) return null;
  const key = programKey(play);
  const newest = sp.rollups.slice(-PLAY_RECORD.callSeasons).map((r) => r.season);
  const indexes: SeasonIndex[] = [];
  for (const s of newest) { const idx = await sp.index(s); if (idx) indexes.push(idx); }
  const calls = callsFaced(indexes, sp.dictionary, key);
  // Rows only for the newest seasons it was run in (the indexes say which).
  const rows: { season: number; wh: Warehouse }[] = [];
  for (const s of calls.seasons.slice(-PLAY_RECORD.targetSeasons)) { const wh = await sp.rows(s); if (wh) rows.push({ season: s, wh }); }
  return { calls: calls.snaps ? calls : null, targets: rows.length ? targetsOf(rows, key) : null };
}
