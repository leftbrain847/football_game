/**
 * Going back in a league, on the device: a season's plays made again, and a new file started from any season's start
 * or week. Both start from the nearest snapshot at or before the season and sim on from there through `simSeasons`
 * (the worker pool when there is one, else the main thread in steps), so they play exactly what the league played and
 * snapshots can thin with age (`STORE_CONFIG.retention`) without losing any season. Both report progress and stop
 * when asked. The decisions are pure (src/league/store/rewind.ts); this file moves bytes.
 */
import { franchiseOf, newDigestState, pendingJobs, configOfSnapshot, snapshotOf, stepYear, withResults, worldOf, type LeagueSave, type LeagueSimConfig, type SeasonSnapshot, type SeasonSummary, type YearJob } from '../../league';
import { openPool, poolSize, type SimPool } from '../league/pool';
import type { FranchiseState } from '../../franchise';
import { lineageOf, lineageWorlds, worldForSeason, type PlaysLineage } from '../../league/store/chunks';
import { branchDigestState, type LeagueDigestState } from '../../league/store/digest';
import { asPlayed, asSaved } from '../../league/learning/as_played';
import { branchKey, newFileFrom, worldAtSeason } from '../../league/store/rewind';
import type { SeasonRollup } from '../../league/warehouse';
import { simSeasons, type SimOptions, type SimSink } from '../league/sim';
import { freeSlot, listSlots, saveFranchise, type SaveBackend } from '../franchise/store';
import { DICT_SEASON, playsSink } from './seasons';
import { getSnapshot, putSnapshot, snapshotHead } from './snapshots';
import type { PlaysStore } from './store';

/** A season a file can go back to (from the first stored snapshot on), with its regular-season weeks. */
export interface RewindChoice { season: number; weeks: number }

/** Progress of a rewind: what it's doing and the share done (0–1). */
export interface RewindProgress { stage: 'seasons' | 'weeks' | 'saving'; share: number; season: number }

export interface RewindOptions {
  onProgress?: (p: RewindProgress) => void;
  /** Stops the run (the original file is untouched; nothing is saved). */
  signal?: AbortSignal;
  /** Sim settings (tests: no workers). */
  sim?: SimOptions;
  pool?: (size: number) => SimPool | null;
}

/** Every stored snapshot along the lineage: [season, world], ascending. */
async function snapshotSeasons(store: PlaysStore, lineage: PlaysLineage): Promise<number[]> {
  const out: number[] = [];
  for (const w of lineageWorlds(lineage)) for (const c of await store.list(w.world)) if (c.kind === 'snapshot' && c.season >= w.from && c.season < w.before) out.push(c.season);
  return [...new Set(out)].sort((a, b) => a - b);
}

/**
 * The seasons this file can start a new file from, newest first: every season from its first stored snapshot to the
 * one it is in now (a season without a snapshot is reached by simming on from the nearest earlier one).
 */
export async function rewindChoices(store: PlaysStore, state: FranchiseState): Promise<RewindChoice[]> {
  const lineage = lineageOf(state), seasons = await snapshotSeasons(store, lineage);
  const heads = new Map<number, number>();
  for (const s of seasons) { const h = await snapshotHead(store, lineage, s); if (h && h.v >= 2) heads.set(s, h.weeks); }
  const firsts = [...heads.keys()];
  if (!firsts.length) return [];
  const out: RewindChoice[] = [];
  let weeks = heads.get(firsts[0]!)!;
  for (let s = firsts[0]!; s <= state.clock.year; s++) { weeks = heads.get(s) ?? weeks; out.push({ season: s, weeks }); }
  return out.reverse();
}

/** The league's save as it stands (the later history and hall a slim snapshot is rebuilt with). */
const laterOf = (state: FranchiseState): Pick<LeagueSave, 'history' | 'hall'> | null => (state.extra?.['league'] as LeagueSave | undefined) ?? null;

const stopped = (signal?: AbortSignal): Error => Object.assign(new Error('Stopped.'), { name: 'AbortError', aborted: !!signal?.aborted });

/**
 * The snapshot of `season`'s start: stored, or made by simming on from the nearest earlier stored one (with workers;
 * `share` reports the seasons simmed). `from`: the file as it is now (its save rebuilds a slim snapshot's history).
 */
export async function snapshotAt(store: PlaysStore, from: FranchiseState, season: number, o: RewindOptions & { share?: (x: number) => void } = {}): Promise<SeasonSnapshot> {
  const lineage = lineageOf(from), stored = (await snapshotSeasons(store, lineage)).filter((s) => s <= season);
  const at = stored[stored.length - 1];
  if (at === undefined) throw new Error(`No snapshot at or before ${season}.`);
  const snap = await getSnapshot(store, lineage, at);
  if (!snap) throw new Error(`The ${at} snapshot can't be read.`);
  if (at === season) return snap;
  if (snap.v !== 2) throw new Error(`The ${at} snapshot is too old to play on from.`);
  const user = snap.userTeamId ?? null;
  let cur = franchiseOf(asPlayed(worldAtSeason(snap, laterOf(from)), snap.learning), user);
  const n = season - at;
  // The seasons between are played under the snapshot's own settings (a switch it does not state was off), never today's defaults.
  const config = configOfSnapshot(snap);
  const run = simSeasons(cur, n, (p) => o.share?.(p.share), async (x) => { cur = x; }, { ...o.sim, config, ...(o.pool ? { pool: o.pool } : {}) });
  const abort = (): void => run.stop();
  o.signal?.addEventListener('abort', abort);
  try {
    const r = await run.done;
    if (o.signal?.aborted || r.seasons < n) throw stopped(o.signal);
    if (r.error) throw new Error(r.error);
  } finally { o.signal?.removeEventListener('abort', abort); }
  // It says the parts it was reached by, and keeps the league's own setting.
  const reached = snapshotOf(worldOf(cur), config, user);
  return { ...reached, world: asSaved(reached.world, snap.world) };
}

/**
 * A season's results as its record keeps them: what a season made again must match before its plays are stored (a
 * backstop: the season's `changedWhilePlayed` stamp decides first).
 */
const resultsOf = (h: SeasonSummary): string => JSON.stringify([h.champion, h.runnerUp, h.records, h.playoffs, h.averages]);

/** Why a season can't be made again (shown to the player as it is). */
export const REMAKE_WORDS = {
  rules: (season: number, week: number): string => `Season ${season} can't be made again: its rules changed from week ${week}, and Make again plays a season from its start. Its results and stats stay; only its full play-by-play is gone from this device.`,
  changed: (season: number): string => `Season ${season} can't be made again: it changed while it was being played (a depth chart or a trade mid-season, or games you played yourself on the field), so playing it again from its start would give different games from the ones on record. Its results and stats stay; only its full play-by-play is gone from this device.`,
  offseason: (season: number, target: number): string => `Season ${target} can't be made again from here: the nearest stored start is season ${season}'s, and season ${season} was changed after its last game (a trade or a depth chart change in the draft room's pause), so playing on from it wouldn't reach season ${target} as it was. Its results and stats stay; only its full play-by-play is gone from this device.`,
  mismatch: (season: number, from: number): string => `Season ${season} can't be made again: ${from === season ? 'playing it again from its start' : `playing on to it from season ${from}'s start (the nearest stored)`} didn't give the results on record, so its games would come out different from the ones that were played. That happens when something done by hand isn't played again (such as your own draft picks), or when the season was played under an older version of the game whose settings this version doesn't have. Its results and stats stay; only its full play-by-play is gone from this device.`,
  unrecorded: (season: number): string => `Season ${season} can't be made again: this file has no record of its results to check the games against.`,
} as const;

/**
 * Throws unless season `h` can be played again from its start as it was played (`target`: the season being made
 * again; an earlier one is only simmed through, so its offseason must be as the sim plays it too).
 */
function unchangedOrThrow(h: SeasonSummary, target: number): void {
  const s = h.year;
  if (h.eras && h.eras.length > 1) throw new Error(REMAKE_WORDS.rules(s, h.eras[1]!.week));
  // A season from before the stamp (its record can't say): the results check decides (J, 2026-12-13).
  if (h.changedWhilePlayed === undefined) return;
  if (h.changedWhilePlayed !== false) throw new Error(REMAKE_WORDS.changed(s));
  if (s < target && h.changedAfterGames !== false) throw new Error(REMAKE_WORDS.offseason(s, target));
}

/**
 * Make a season's every play again (rows and player weeks), from its snapshot or the nearest earlier one (the
 * seasons between are simmed on; their missing rows are stored on the way). `state`: the file as it is now.
 * Played games stay as played (docs/decisions/played_games_stay.md): a season replays from its start under one world,
 * so one changed part-way through (a rule, a depth chart, a trade, a game the person played on the field) would come
 * out as other games. Every season from the snapshot to `season` is checked before any sim (`unchangedOrThrow`):
 * refused (this throws with the reason, nothing stored) unless its rules held all year and its record is stamped
 * unchanged (`changedWhilePlayed` false, or absent on a season from before the stamp, left to the results check; for a season before `season`, whose offseason leads into the next,
 * `changedAfterGames` false too). As a backstop each season simmed must also give the results its record holds, or
 * nothing of it is stored and this throws (`REMAKE_WORDS.mismatch`); seasons earlier in the chain that passed have had
 * their missing rows stored by then (they are that season's own games).
 */
export async function remakeSeason(store: PlaysStore, state: FranchiseState, season: number, o: { onProgress?: (share: number) => void; sim?: SimOptions; signal?: AbortSignal } = {}): Promise<void> {
  const lineage = lineageOf(state);
  const stored = (await snapshotSeasons(store, lineage)).filter((s) => s <= season), at = stored[stored.length - 1];
  if (at === undefined) throw new Error(`No snapshot at or before ${season}.`);
  const snap = await getSnapshot(store, lineage, at);
  if (!snap) throw new Error(`The ${at} snapshot can't be read.`);
  if (snap.v !== 2 && snap.season !== season) throw new Error(`The ${snap.season} snapshot is too old to play on from.`);
  const start = snap.v === 2 ? franchiseOf(asPlayed(worldAtSeason(snap, laterOf(state)), snap.learning), snap.userTeamId ?? null) : franchiseOf(snap.world, snap.userTeamId ?? null);
  // The record each season simmed must match: the file's own history (a snapshot's may be slim).
  const recorded = new Map((laterOf(state)?.history ?? []).map((h) => [h.year, h]));
  for (let s = snap.season; s <= season; s++) {
    const h = recorded.get(s);
    if (!h) throw new Error(REMAKE_WORDS.unrecorded(s));
    unchangedOrThrow(h, season);
  }
  const have = new Set((await store.list(worldForSeason(lineage, season))).filter((c) => c.kind === 'rows').map((c) => c.season));
  // Only rows and player weeks are written: everything kept forever is already in the store. A season's are held
  // until its results are checked against its record (`onSeason`, right after).
  let held: { season: number; rows: unknown; weeks: unknown } | null = null;
  const sink: SimSink = {
    state: async () => newDigestState(),
    lastSnapshot: async () => snap.season + 1e6,
    snapshot: async () => {},
    week: async () => {},
    parts: async () => [],
    season: async (d) => { held = d.season !== season && have.has(d.season) ? null : { season: d.season, rows: d.rows, weeks: d.weeks }; },
  };
  let year = snap.season - 1;
  const checked = async (next: FranchiseState): Promise<void> => {
    year++;
    const h = laterOf(next)?.history.find((x) => x.year === year), was = recorded.get(year)!;
    if (!h || resultsOf(h) !== resultsOf(was)) throw new Error(REMAKE_WORDS.mismatch(year, snap.season));
    const d = held as { season: number; rows: unknown; weeks: unknown } | null;
    held = null;
    if (!d || d.season !== year) return;
    const world = worldForSeason(lineage, year);
    await store.put({ world, kind: 'rows', season: year }, d.rows);
    await store.put({ world, kind: 'weeks', season: year }, d.weeks);
  };
  const n = season - snap.season + 1;
  const run = simSeasons(start, n, (p) => o.onProgress?.(p.share), checked, { ...o.sim, config: configOfSnapshot(snap), sink, policy: { snapshotEvery: Number.MAX_SAFE_INTEGER } });
  const abort = (): void => run.stop();
  o.signal?.addEventListener('abort', abort);
  try {
    const r = await run.done;
    if (r.error) throw new Error(r.error);
    if (r.seasons < n) throw stopped(o.signal);
  } finally { o.signal?.removeEventListener('abort', abort); }
}

export interface StartedFile { slot: string; lineage: PlaysLineage; season: number; week: number }

/**
 * A new file from `season`'s start (`week` 0) or after one of its regular-season weeks, saved in a new slot named
 * `name`. The original file and its stored seasons are not touched: the new file's own seasons go under a new key,
 * and its earlier ones are read from the original's (`extra.plays` lineage). Any season works: one without a
 * snapshot is reached by simming on from the nearest earlier one.
 */
export async function startNewFile(store: PlaysStore, saves: SaveBackend, from: FranchiseState, o: { season: number; week: number; name: string; savedAt: string } & RewindOptions): Promise<StartedFile> {
  if (!freeSlot(await listSlots(saves))) throw new Error('Every save slot is full. Delete one first.');
  const parent = lineageOf(from);
  // Seasons first (most of the work when the snapshot is far back), then the weeks: the share is split by their count.
  const head = (await snapshotSeasons(store, parent)).filter((s) => s <= o.season).pop() ?? o.season;
  const years = o.season - head, total = Math.max(1, years + (o.week > 0 ? 1 : 0));
  const tell = (stage: RewindProgress['stage'], share: number): void => o.onProgress?.({ stage, share: Math.min(1, share), season: o.season });
  const snap = await snapshotAt(store, from, o.season, { ...o, share: (x) => tell('seasons', (x * years) / total) });
  if (o.signal?.aborted) throw stopped(o.signal);
  const taken = new Set((await store.list()).map((c) => c.world));
  let k = 0;
  while (taken.has(branchKey(parent, o.season, k))) k++;
  const key = branchKey(parent, o.season, k);
  // Weeks are re-played in workers when there are (a week's games in parallel), else here; the same games either way.
  const pool = o.week > 0 ? (o.pool ?? o.sim?.pool ?? openPool)(poolSize(typeof navigator === 'undefined' ? undefined : navigator.hardwareConcurrency)) : null;
  let key0 = 0, sent: YearJob['context'] | null = null, weeksDone = 0;
  const step = async (j: YearJob, f: (j: YearJob) => Promise<YearJob>): Promise<YearJob> => {
    if (o.signal?.aborted) throw stopped(o.signal);
    const next = await f(j);
    tell('weeks', (years + ++weeksDone / Math.max(1, o.week)) / total);
    return next;
  };
  const inPool = pool ? (j: YearJob) => step(j, async (x) => {
    if (x.context !== sent) { sent = x.context; pool.setContext(++key0, sent); }
    return withResults(x, await pool.play(key0, pendingJobs(x)));
  }) : undefined;
  const here = (j: YearJob) => step(j, async (x) => { let y = x; const at = y.season.week; while (y.stage === 'season' && y.season.week === at && pendingJobs(y).length) { y = stepYear(y); await new Promise((ok) => setTimeout(ok, 0)); } return y; });
  let nf;
  try { nf = await newFileFrom(snap, from, { week: o.week, key, play: inPool ?? here }); }
  catch (e) {
    if (!pool || o.signal?.aborted) throw e;
    // A worker failed: the weeks again, here.
    weeksDone = 0;
    nf = await newFileFrom(snap, from, { week: o.week, key, play: here });
  } finally { pool?.close(); }
  if (o.signal?.aborted) throw stopped(o.signal);
  tell('saving', 1);
  // The new file's place in the store: its first season's snapshot (stored whole under its own key), the weeks
  // re-played, and its state (the parent's dictionary, and what the parent's seasons before it had seen).
  await putSnapshot(store, key, snap);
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
