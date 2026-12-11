/**
 * The plays store's bookkeeping, pure: what a stored chunk is, the byte budget, and which chunks go when the budget
 * is full. The bytes live in IndexedDB (src/client/plays/store.ts); everything that decides lives here, tested.
 *
 * A chunk is one blob keyed by (world, kind, season). Kinds:
 * - `rows`: a season's play log (`packWarehouse` of every game), the big one. The only kind that is ever evicted:
 *   it can always be made again, exactly, by re-simming the season from its `snapshot` (./season_log.ts).
 * - `snapshot`: the league world as the season began, plus the sim settings, its adaptive programs as references into
 *   `programs`. Written every season; thinned with age by `STORE_CONFIG.retention` (`snapshotKept`): a snapshot past
 *   its tier may be evicted after every evictable row, and any season still comes back by simming on from an earlier
 *   one (rewind and Make again chain forward).
 * - `programs`: adaptive play programs by content hash (a season's chunk holds the ones first stored that season), so a
 *   program that lives for decades is stored once; every version is kept. Kept forever.
 * - `books`: each team's playbook that season (program references, mastery, origin, lineage). Kept forever, so any
 *   season's playbooks come back even when its snapshot has been thinned.
 * - `people`, `blobs`: what a snapshot shares with others (a player's fixed details; any big part by content hash),
 *   in the chunk of the season that first stored it (./snapcodec.ts). Kept forever.
 * - `codec`: what the store already holds, for the next snapshot's encoder (one chunk at season 0, rewritten).
 * - `index`, `rollup`: narrow per-season tables and season rollups built from `rows` (built elsewhere). Kept forever.
 * - `keep`: flagged plays kept forever even when their season's rows go (a family's first snap, records).
 * - `lines`: player season lines (`player_season`, src/league/warehouse/lines.ts). Kept forever.
 * - `weeks`: player game lines (`player_week`). Evicted with the season's rows (a re-sim makes both again).
 * - `dict`: the league's warehouse state (digest.ts `LeagueDigestState`), one chunk at season 0. Kept forever.
 * - `reel`: one of the player's reels (./reels.ts), keyed by the league's first world and the reel's id in place of a
 *   season. Each holds its plays whole, so it never depends on a season's rows. Kept forever (never evicted).
 * - `part`: a season in progress, one chunk per finished week (season = year × 1000 + week): the week's play log,
 *   so a run stopped mid-season (a closed tab, the phone locking) resumes with every row. Deleted once the season ends.
 * A chunk's value is JSON, or bytes as they are (`ChunkMeta.bin`).
 */

export const CHUNK_KINDS = ['rows', 'snapshot', 'index', 'rollup', 'keep', 'lines', 'weeks', 'dict', 'part', 'programs', 'books', 'people', 'blobs', 'codec', 'reel'] as const;
/** Kinds that aren't a season of their own in the Data panel (parts of other seasons, or the league's). */
export const SIDE_KINDS: readonly ChunkKind[] = ['part', 'dict', 'programs', 'people', 'blobs', 'codec', 'reel'];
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
  evictable: ['rows', 'weeks'] as readonly ChunkKind[],
  /** Which snapshots are kept for good as they age; the rest may go after the rows (`snapshotKept`). */
  retention: [{ newest: 50, every: 1 }, { newest: 250, every: 5 }, { newest: null, every: 25 }] as readonly RetentionTier[],
};
export type StoreConfig = typeof STORE_CONFIG;

/**
 * A retention tier: snapshots fewer than `newest` seasons older than the league's latest one (null: any age) keep
 * every `every`th season, counted from the league's first. Tiers are read in order; the first that fits applies.
 */
export interface RetentionTier { newest: number | null; every: number }

/** Whether a season's snapshot is kept for good: the first season always; after that, by its age's tier. */
export function snapshotKept(season: number, first: number, latest: number, tiers: readonly RetentionTier[] = STORE_CONFIG.retention): boolean {
  const age = latest - season, t = tiers.find((x) => x.newest === null || age < x.newest);
  return !t || (season - first) % Math.max(1, t.every) === 0;
}

/** Snapshots past their tier, per world (oldest first): what may go once no rows are left to evict. */
export function thinnedSnapshots(chunks: readonly ChunkMeta[], tiers: readonly RetentionTier[] = STORE_CONFIG.retention): ChunkMeta[] {
  const span = new Map<string, { first: number; latest: number }>();
  for (const c of chunks) {
    if (c.kind !== 'snapshot') continue;
    const s = span.get(c.world);
    span.set(c.world, s ? { first: Math.min(s.first, c.season), latest: Math.max(s.latest, c.season) } : { first: c.season, latest: c.season });
  }
  return chunks.filter((c) => c.kind === 'snapshot' && !snapshotKept(c.season, span.get(c.world)!.first, span.get(c.world)!.latest, tiers)).sort((a, b) => a.season - b.season || a.written - b.written);
}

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
  /** The value was bytes (a `Uint8Array`), stored as they are rather than as JSON. */
  bin?: boolean;
}

/** A `part` chunk's season number: the year and the week it holds. */
export const partSeason = (year: number, week: number): number => year * 1000 + week;
export const partOf = (season: number): { year: number; week: number } => ({ year: Math.floor(season / 1000), week: season % 1000 });

/** The key as one string (the IndexedDB key). Seasons are padded so they sort as numbers. */
export const chunkId = (k: ChunkKey): string => `${k.world}/${k.kind}/${String(k.season).padStart(6, '0')}`;

export function parseChunkId(id: string): ChunkKey | null {
  const m = /^(.*)\/([a-z]+)\/(\d+)$/.exec(id);
  if (!m || !(CHUNK_KINDS as readonly string[]).includes(m[2]!)) return null;
  return { world: m[1]!, kind: m[2] as ChunkKind, season: Number(m[3]) };
}

/**
 * Where a file's seasons live in the store, and where its earlier seasons are: a file started from a point in another
 * file's history (rewind.ts) has its own key, and reads the seasons before that point from the file it came from.
 * Kept in the franchise as `extra.plays`.
 */
export interface PlaysLineage {
  world: string;
  /** The file this one was started from, and the first season that is this file's own. */
  parent?: { world: string; from: number; lineage?: PlaysLineage };
}

/** A franchise's league as the store names it: its seed (a new franchise is a new league, a reload is the same one). */
export const worldKey = (f: { seed: number; extra?: Record<string, unknown> }): string => lineageOf(f).world;

/** The franchise's lineage: `extra.plays`, or its own league with no parent. */
export function lineageOf(f: { seed: number; extra?: Record<string, unknown> }): PlaysLineage {
  const l = f.extra?.['plays'];
  if (typeof l === 'object' && l !== null && typeof (l as PlaysLineage).world === 'string') return l as PlaysLineage;
  return { world: `league-${f.seed >>> 0}` };
}

/** Which stored world holds a season for this lineage (its own from `parent.from` on, the parent's before). */
export function worldForSeason(l: PlaysLineage, season: number): string {
  let cur: PlaysLineage | undefined = l;
  while (cur?.parent && season < cur.parent.from) cur = cur.parent.lineage ?? { world: cur.parent.world };
  return cur?.world ?? l.world;
}

/** Every world a lineage reads, with the seasons it reads there: [world, from, before) (before: Infinity for its own). */
export function lineageWorlds(l: PlaysLineage): { world: string; from: number; before: number }[] {
  const out: { world: string; from: number; before: number }[] = [];
  let cur: PlaysLineage | undefined = l, before = Infinity;
  while (cur) {
    const from = cur.parent ? cur.parent.from : -Infinity;
    out.push({ world: cur.world, from, before });
    if (!cur.parent) break;
    before = cur.parent.from;
    cur = cur.parent.lineage ?? { world: cur.parent.world };
  }
  return out;
}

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
  const order = [
    ...chunks.filter((c) => cfg.evictable.includes(c.kind) && !keep.has(chunkId(c))).sort((a, b) => a.season - b.season || a.written - b.written),
    ...thinnedSnapshots(chunks, cfg.retention).filter((c) => !keep.has(chunkId(c))),
  ];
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
    if (c.world !== world || SIDE_KINDS.includes(c.kind)) continue;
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
