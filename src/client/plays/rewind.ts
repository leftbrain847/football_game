/**
 * Going back in a league, on the device: seasons made again from their snapshot (chained from the nearest one when a
 * season has none, `snapshotEvery` > 1), and a new file started from any season's start or week. Both run the league
 * through `simSeasons` (the worker pool when there is one, else the main thread in steps), so they play exactly what
 * the sim played. The decisions are pure (src/league/store/rewind.ts); this file moves bytes.
 */
import { franchiseOf, newDigestState, pendingJobs, withResults, type LeagueSave, type LeagueSimConfig, type SeasonSnapshot, type YearJob } from '../../league';
import { openPool, poolSize, type SimPool } from '../league/pool';
import type { FranchiseState } from '../../franchise';
import { lineageOf, lineageWorlds, worldForSeason, type PlaysLineage } from '../../league/store/chunks';
import { branchDigestState, type LeagueDigestState } from '../../league/store/digest';
import { branchKey, newFileFrom, worldAtSeason } from '../../league/store/rewind';
import type { SeasonRollup } from '../../league/warehouse';
import { simSeasons, type SimOptions, type SimSink } from '../league/sim';
import { freeSlot, listSlots, saveFranchise, type SaveBackend } from '../franchise/store';
import { DICT_SEASON, playsSink } from './seasons';
import type { PlaysStore } from './store';

/** A season a file can go back to: it has a snapshot somewhere along the file's lineage. */
export interface RewindChoice { season: number; weeks: number }

/** The seasons this file can start a new file from (their snapshots are v2), newest first. */
export async function rewindChoices(store: PlaysStore, lineage: PlaysLineage): Promise<RewindChoice[]> {
  const out: RewindChoice[] = [];
  for (const w of lineageWorlds(lineage)) {
    for (const c of await store.list(w.world)) {
      if (c.kind !== 'snapshot' || c.season < w.from || c.season >= w.before) continue;
      const s = await store.get<SeasonSnapshot>({ world: w.world, kind: 'snapshot', season: c.season });
      if (s?.v === 2) out.push({ season: c.season, weeks: s.config.calendar.regularSeasonWeeks });
    }
  }
  return out.sort((a, b) => b.season - a.season);
}

/** The snapshot nearest at or before `season` along the lineage (null: none). */
async function nearestSnapshot(store: PlaysStore, lineage: PlaysLineage, season: number): Promise<SeasonSnapshot | null> {
  let best: { world: string; season: number } | null = null;
  for (const w of lineageWorlds(lineage)) for (const c of await store.list(w.world)) {
    if (c.kind === 'snapshot' && c.season >= w.from && c.season < w.before && c.season <= season && (!best || c.season > best.season)) best = { world: w.world, season: c.season };
  }
  return best ? store.get<SeasonSnapshot>({ world: best.world, kind: 'snapshot', season: best.season }) : null;
}

/** The league's save as it stands (the later history and hall a slim snapshot is rebuilt with). */
const laterOf = (state: FranchiseState): Pick<LeagueSave, 'history' | 'hall'> | null => (state.extra?.['league'] as LeagueSave | undefined) ?? null;

/**
 * Make a season's every play again (rows and player weeks), from its snapshot or, with none, from the nearest earlier
 * one, simming the seasons between (their missing rows are stored on the way). `state`: the file as it is now.
 */
export async function remakeSeason(store: PlaysStore, state: FranchiseState, season: number, o: { onProgress?: (share: number) => void; sim?: SimOptions } = {}): Promise<void> {
  const lineage = lineageOf(state);
  const snap = await nearestSnapshot(store, lineage, season);
  if (!snap) throw new Error(`No snapshot at or before ${season}.`);
  if (snap.v !== 2 && snap.season !== season) throw new Error(`The ${snap.season} snapshot is too old to play on from.`);
  const start = snap.v === 2 ? franchiseOf(worldAtSeason(snap, laterOf(state)), snap.userTeamId ?? null) : franchiseOf(snap.world, snap.userTeamId ?? null);
  const have = new Set((await store.list(worldForSeason(lineage, season))).filter((c) => c.kind === 'rows').map((c) => c.season));
  // Only rows and player weeks are written: everything kept forever is already in the store.
  const sink: SimSink = {
    state: async () => newDigestState(),
    lastSnapshot: async () => snap.season + 1e6,
    snapshot: async () => {},
    week: async () => {},
    parts: async () => [],
    season: async (d) => {
      const world = worldForSeason(lineage, d.season);
      if (d.season !== season && have.has(d.season)) return;
      await store.put({ world, kind: 'rows', season: d.season }, d.rows);
      await store.put({ world, kind: 'weeks', season: d.season }, d.weeks);
    },
  };
  const n = season - snap.season + 1;
  const run = simSeasons(start, n, (p) => o.onProgress?.(p.share), async () => {}, { ...o.sim, config: snap.config as LeagueSimConfig, sink, policy: { snapshotEvery: Number.MAX_SAFE_INTEGER } });
  const r = await run.done;
  if (r.error) throw new Error(r.error);
  if (r.seasons < n) throw new Error('Stopped before the season was made again.');
}

export interface StartedFile { slot: string; lineage: PlaysLineage; season: number; week: number }

/**
 * A new file from `season`'s start (`week` 0) or after one of its regular-season weeks, saved in a new slot named
 * `name`. The original file and its stored seasons are not touched: the new file's own seasons go under a new key,
 * and its earlier ones are read from the original's (`extra.plays` lineage).
 */
export async function startNewFile(store: PlaysStore, saves: SaveBackend, from: FranchiseState, o: { season: number; week: number; name: string; savedAt: string; pool?: (size: number) => SimPool | null }): Promise<StartedFile> {
  if (!freeSlot(await listSlots(saves))) throw new Error('Every save slot is full. Delete one first.');
  const parent = lineageOf(from), at = worldForSeason(parent, o.season);
  const snap = await store.get<SeasonSnapshot>({ world: at, kind: 'snapshot', season: o.season });
  if (!snap) throw new Error(`No snapshot of ${o.season} on this device.`);
  const taken = new Set((await store.list()).map((c) => c.world));
  let k = 0;
  while (taken.has(branchKey(parent, o.season, k))) k++;
  const key = branchKey(parent, o.season, k);
  // Weeks are re-played in workers when there are (a week's games in parallel), else here; the same games either way.
  const pool = o.week > 0 ? (o.pool ?? openPool)(poolSize(typeof navigator === 'undefined' ? undefined : navigator.hardwareConcurrency)) : null;
  let key0 = 0, sent: YearJob['context'] | null = null;
  const play = pool ? async (j: YearJob): Promise<YearJob> => {
    if (j.context !== sent) { sent = j.context; pool.setContext(++key0, sent); }
    return withResults(j, await pool.play(key0, pendingJobs(j)));
  } : undefined;
  let nf;
  try { nf = await newFileFrom(snap, from, { week: o.week, key, ...(play ? { play } : {}) }); }
  catch (e) {
    if (!pool) throw e;
    // A worker failed: the weeks again, here.
    nf = await newFileFrom(snap, from, { week: o.week, key });
  } finally { pool?.close(); }
  // The new file's place in the store: its first season's snapshot, the weeks re-played, and its state (the parent's
  // dictionary, and what the parent's seasons before it had seen).
  await store.put({ world: key, kind: 'snapshot', season: o.season }, snap);
  const sink = playsSink(store, key);
  for (const p of nf.parts) await sink.week(o.season, p);
  const parentDict = await store.get<LeagueDigestState>({ world: parent.world, kind: 'dict', season: DICT_SEASON });
  const rollups: SeasonRollup[] = [];
  for (const w of lineageWorlds(parent)) for (const c of await store.list(w.world)) {
    if (c.kind === 'rollup' && c.season >= w.from && c.season < w.before && c.season < o.season) { const r = await store.get<SeasonRollup>({ world: w.world, kind: 'rollup', season: c.season }); if (r) rollups.push(r); }
  }
  await store.put({ world: key, kind: 'dict', season: DICT_SEASON }, branchDigestState(parentDict, rollups, o.season));
  const slot = await saveFranchise(saves, null, nf.state, o.name, o.savedAt);
  return { slot, lineage: nf.lineage, season: nf.season, week: nf.week };
}
