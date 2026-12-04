/**
 * The plays store's bookkeeping, pure: what a stored chunk is, the byte budget, and which chunks go when the budget
 * is full. The bytes live in IndexedDB (src/client/plays/store.ts); everything that decides lives here, tested.
 *
 * A chunk is one blob keyed by (world, kind, season). Kinds:
 * - `rows`: a season's play log (`packWarehouse` of every game), the big one. The only kind that is ever evicted:
 *   it can always be made again, exactly, by re-simming the season from its `snapshot` (./season_log.ts).
 * - `snapshot`: the league world as the season began, plus the sim settings. Kept forever (about 250 KB gzipped).
 * - `index`, `rollup`: narrow per-season tables and season rollups built from `rows` (built elsewhere). Kept forever.
 * - `keep`: flagged plays kept forever even when their season's rows go (a family's first snap, records).
 */

export const CHUNK_KINDS = ['rows', 'snapshot', 'index', 'rollup', 'keep'] as const;
export type ChunkKind = (typeof CHUNK_KINDS)[number];

export const STORE_CONFIG = {
  /** The IndexedDB database (its own, apart from the franchise save). */
  db: 'football-game-plays',
  dbVersion: 1,
  /** The budget a player starts with (bytes): a few hundred seasons of full rows on top of every season's snapshot. */
  defaultBudget: 500 * 1024 * 1024,
  /** Budget choices offered in the Data panel (MB). */
  budgetsMb: [100, 250, 500, 1000, 2000],
  /** At most this share of the quota the browser reports is used, whatever the budget says. */
  quotaShare: 0.5,
  /** Never below this, even when the quota looks small (bytes): the snapshots and indexes must fit. */
  minBudget: 50 * 1024 * 1024,
  /** Kinds that may be evicted, oldest season first. */
  evictable: ['rows'] as readonly ChunkKind[],
};
export type StoreConfig = typeof STORE_CONFIG;

/** Where a chunk lives. `world`: the franchise's league (see `worldKey`). Season: the league year. */
export interface ChunkKey { world: string; kind: ChunkKind; season: number }

/** What the store knows of a chunk without reading it. */
export interface ChunkMeta extends ChunkKey {
  /** Bytes as stored. */
  bytes: number;
  /** Bytes before compression. */
  raw: number;
  /** Whether the stored bytes are gzip (false where the browser has no CompressionStream). */
  gzip: boolean;
  /** Order of writing (a counter the store keeps): breaks ties between seasons of different worlds. */
  written: number;
}

/** The key as one string (the IndexedDB key). Seasons are padded so they sort as numbers. */
export const chunkId = (k: ChunkKey): string => `${k.world}/${k.kind}/${String(k.season).padStart(6, '0')}`;

export function parseChunkId(id: string): ChunkKey | null {
  const m = /^(.*)\/([a-z]+)\/(\d+)$/.exec(id);
  if (!m || !(CHUNK_KINDS as readonly string[]).includes(m[2]!)) return null;
  return { world: m[1]!, kind: m[2] as ChunkKind, season: Number(m[3]) };
}

/** A franchise's league as the store names it: its seed (a new franchise is a new league, a reload is the same one). */
export const worldKey = (f: { seed: number }): string => `league-${f.seed >>> 0}`;

/** The budget in force: the setting, no more than `quotaShare` of the quota the browser reports, no less than `minBudget`. */
export function budgetFor(setting: number, quota: number | null, cfg: StoreConfig = STORE_CONFIG): number {
  const cap = quota && quota > 0 ? Math.floor(quota * cfg.quotaShare) : Infinity;
  return Math.max(cfg.minBudget, Math.min(setting, cap));
}

/**
 * Which chunks to delete so that `incoming` more bytes fit in `budget`: evictable kinds only, oldest season first
 * (then oldest written), never a chunk named in `protect` (the season being written). The chunks that stay may
 * still be over the budget when nothing evictable is left; `over` says by how much.
 */
export function planEviction(chunks: readonly ChunkMeta[], budget: number, incoming = 0, protect: readonly string[] = [], cfg: StoreConfig = STORE_CONFIG): { evict: ChunkMeta[]; over: number } {
  let used = chunks.reduce((n, c) => n + c.bytes, 0) + incoming;
  const keep = new Set(protect);
  const order = chunks.filter((c) => cfg.evictable.includes(c.kind) && !keep.has(chunkId(c))).sort((a, b) => a.season - b.season || a.written - b.written);
  const evict: ChunkMeta[] = [];
  for (const c of order) {
    if (used <= budget) break;
    evict.push(c);
    used -= c.bytes;
  }
  return { evict, over: Math.max(0, used - budget) };
}

/** A world's seasons as the Data panel shows them: full rows on the device, or regenerable from a snapshot. */
export interface SeasonStatus { season: number; rows: boolean; snapshot: boolean; bytes: number }

export function seasonsOf(chunks: readonly ChunkMeta[], world: string): SeasonStatus[] {
  const by = new Map<number, SeasonStatus>();
  for (const c of chunks) {
    if (c.world !== world) continue;
    const s = by.get(c.season) ?? { season: c.season, rows: false, snapshot: false, bytes: 0 };
    if (c.kind === 'rows') s.rows = true;
    if (c.kind === 'snapshot') s.snapshot = true;
    s.bytes += c.bytes;
    by.set(c.season, s);
  }
  return [...by.values()].sort((a, b) => a.season - b.season);
}

/** Bytes as a person reads them: "1.8 MB". */
export function bytesWords(n: number): string {
  const kb = 1024, mb = kb * 1024, gb = mb * 1024;
  if (n < kb) return `${n} B`;
  if (n < mb) return `${(n / kb).toFixed(n < 10 * kb ? 1 : 0)} KB`;
  if (n < gb) return `${(n / mb).toFixed(n < 10 * mb ? 1 : 0)} MB`;
  return `${(n / gb).toFixed(1)} GB`;
}
