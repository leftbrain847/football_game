/**
 * The plays store as what the insight screens read (src/league/insight/source.ts's `partsSource` takes these parts;
 * the host adds the vocabulary and season lines from the league it has open). Reads across a file's lineage: a file
 * started from another one (rewind) reads the parent's seasons before it began, its own after.
 *
 * First paint reads only the rollups and the dictionary (a few KB a season); indexes, player rows and full rows load
 * when asked, one season at a time, and are kept once loaded.
 */
import { unpackWarehouse, type PackedWarehouse, type Warehouse } from '../../league';
import { lineageWorlds, worldForSeason, type PlaysLineage } from '../../league/store/chunks';
import { gradeIndex, type KeptPlays, type LeagueDigestState } from '../../league/store/digest';
import { emptyDictionary, packSeasonIndex, unpackLines, unpackSeasonIndex, withFantasy, type Dictionary, type PlayerSeason, type SeasonIndex, type SeasonRollup } from '../../league/warehouse';
import { DICT_SEASON } from './seasons';
import { getBooks } from './snapshots';
import type { BookEntry } from '../../league/adapt/staff';
import type { PlaysStore } from './store';

/**
 * A player season as the insight screens read it: our `player_season` row plus `player_name` (nflverse has both
 * names; ours are the same) and fantasy points worked out (standard and PPR), regular season and playoffs apart.
 */
export type InsightPlayerSeason = PlayerSeason & { player_name: string; fantasy_points: number; fantasy_points_ppr: number };

export interface StoreParts {
  rollups: SeasonRollup[];
  dictionary: Dictionary;
  index(season: number): Promise<SeasonIndex | null>;
  /** Regular season rows (playoffs: `playerSeasonsAll`). */
  playerSeasons(season: number): Promise<InsightPlayerSeason[] | null>;
  playerSeasonsAll(season: number): Promise<InsightPlayerSeason[] | null>;
  /** Full rows, while the device still has them (null once evicted: a re-sim from the snapshot makes them again). */
  rows(season: number): Promise<Warehouse | null>;
  /** The rows' games and plays alone, not kept (src/league/insight/source.ts `SeasonNames`). */
  names(season: number): Promise<Pick<Warehouse, 'games' | 'programs'> | null>;
  /** Every team's playbook that season (the `books` chunk: kept for every season, snapshot or not). */
  books(season: number): Promise<Record<string, BookEntry[]> | null>;
}

/** The backfills waiting on each store (every `storeParts` over it shares the queue). */
const backfills = new WeakMap<PlaysStore, { waiting: { season: number; run: () => void }[]; busy: boolean }>();

/** Runs `f` when it's this season's turn: one backfill at a time per store, the oldest season waiting first. */
function backfill<T>(store: PlaysStore, season: number, f: () => Promise<T>): Promise<T> {
  let q = backfills.get(store);
  if (!q) backfills.set(store, (q = { waiting: [], busy: false }));
  const queue = q;
  const next = (): void => {
    if (queue.busy || !queue.waiting.length) return;
    const i = queue.waiting.reduce((k, w, j) => (w.season < queue.waiting[k]!.season ? j : k), 0);
    const [job] = queue.waiting.splice(i, 1);
    queue.busy = true;
    job!.run();
  };
  return new Promise<T>((ok, fail) => {
    queue.waiting.push({ season, run: () => { f().then(ok, fail).finally(() => { queue.busy = false; next(); }); } });
    // Started a turn later, so indexes asked for together (Insight opens several at once) can queue up first.
    void Promise.resolve().then(next);
  });
}

/** Everything the store has for a file, read along its lineage. */
export async function storeParts(store: PlaysStore, lineage: PlaysLineage): Promise<StoreParts> {
  const rollups: SeasonRollup[] = [];
  let dictionary: Dictionary | null = null;
  for (const w of lineageWorlds(lineage)) {
    const metas = (await store.list(w.world)).filter((c) => c.kind === 'rollup' && c.season >= w.from && c.season < w.before);
    for (const m of metas) { const r = await store.get<SeasonRollup>({ world: w.world, kind: 'rollup', season: m.season }); if (r) rollups.push(r); }
    // The newest file in the lineage that has a dictionary has the whole of it (a new file starts from its parent's).
    dictionary ??= (await store.get<LeagueDigestState>({ world: w.world, kind: 'dict', season: DICT_SEASON }))?.dict ?? null;
  }
  rollups.sort((a, b) => a.season - b.season);
  const dict = dictionary ?? emptyDictionary();
  const cache = new Map<string, Promise<unknown>>();
  const once = <T>(k: string, f: () => Promise<T>): Promise<T> => { let p = cache.get(k); if (!p) { p = f(); cache.set(k, p); } return p as Promise<T>; };
  const at = (season: number): string => worldForSeason(lineage, season);
  const seasons = (season: number): Promise<InsightPlayerSeason[] | null> => once(`lines/${season}`, async () => {
    const b = await store.get<Uint8Array>({ world: at(season), kind: 'lines', season });
    if (!b) return null;
    const t = unpackLines(b);
    return t.kind === 'seasons' ? t.rows.map((r) => ({ ...withFantasy(r), player_name: r.player_display_name })) as InsightPlayerSeason[] : null;
  });
  // An index from before grades (format 1–2): graded once from its rows while they're stored, and stored again as
  // format 3 so the grades outlive the rows. Rows gone: it stays ungraded (every row `NO_GRADE`; a re-sim brings the
  // rows back). Never fails: anything that goes wrong leaves it ungraded for this session (the cache keeps the answer).
  // One season at a time, oldest first among those waiting: each write-back can push the store over budget, and the
  // oldest seasons' rows go first, so the next season reads its rows only after the last write-back's eviction is done
  // (gone by then: left ungraded, never graded half-read), and the seasons whose rows are next to go are graded first.
  const gradeOld = async (world: string, season: number, idx: SeasonIndex, stamp: number | undefined): Promise<SeasonIndex> => {
    const packed = await store.get<PackedWarehouse>({ world, kind: 'rows', season });
    if (!packed) return idx;
    const wh = unpackWarehouse(packed);
    if (wh.plays.length !== idx.rows) return idx; // not this index's rows: left ungraded rather than graded wrong
    gradeIndex(idx, wh, await store.get<KeptPlays>({ world, kind: 'keep', season }));
    try {
      // Only over the chunk it was graded from: another tab (or a re-sim) may have written a newer index meanwhile.
      if (await stampOf(world, season) === stamp) await store.put({ world, kind: 'index', season }, packSeasonIndex(idx, dict));
    } catch { /* not stored (quota full, read-only, private mode): the grades still serve this session; tried again next open */ }
    return idx;
  };
  const stampOf = async (world: string, season: number): Promise<number | undefined> =>
    (await store.list(world)).find((m) => m.kind === 'index' && m.season === season)?.written;
  return {
    rollups,
    dictionary: dict,
    index: (season) => once(`index/${season}`, async () => {
      const world = at(season), stamp = await stampOf(world, season), b = await store.get<Uint8Array>({ world, kind: 'index', season });
      if (!b) return null;
      const idx = unpackSeasonIndex(b, dict);
      return idx.graded ? idx : backfill(store, season, () => gradeOld(world, season, idx, stamp).catch(() => idx));
    }),
    playerSeasonsAll: seasons,
    playerSeasons: async (season) => (await seasons(season))?.filter((r) => r.season_type === 'REG') ?? null,
    books: (season) => once(`books/${season}`, () => getBooks(store, lineage, season)),
    names: async (season) => {
      const p = await store.get<PackedWarehouse>({ world: at(season), kind: 'rows', season });
      return p ? { games: p.dims.games, programs: p.dims.programs } : null;
    },
    rows: (season) => once(`rows/${season}`, async () => {
      const p = await store.get<PackedWarehouse>({ world: at(season), kind: 'rows', season });
      return p ? unpackWarehouse(p) : null;
    }),
  };
}
