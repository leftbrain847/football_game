/**
 * The plays store on this device: its own IndexedDB database (`football-game-plays`, apart from the franchise save),
 * chunks of bytes keyed by (league, kind, season), gzipped with the browser's CompressionStream (no dependency;
 * stored as is where a browser has none, and the chunk says so). A byte budget holds it: when a write would go over,
 * the oldest seasons' `rows` are deleted first (src/league/store/chunks.ts `planEviction`); snapshots, indexes,
 * rollups and kept plays are never deleted, so every season stays regenerable (`regenerateSeason`).
 *
 * Two object stores: `meta` (what each chunk is, read whole to plan) and `data` (the bytes, read one at a time).
 * Memory stand-in when IndexedDB won't open (private mode): the data lasts until the page closes and the panel says so.
 */
import { budgetFor, chunkId, planEviction, STORE_CONFIG, type ChunkKey, type ChunkMeta, type StoreConfig } from '../../league/store/chunks';

/** Where chunks go: IndexedDB, or memory (tests, private mode). */
export interface ChunkBackend {
  kind: 'indexeddb' | 'memory';
  metas(): Promise<ChunkMeta[]>;
  read(id: string): Promise<Uint8Array | null>;
  write(meta: ChunkMeta, data: Uint8Array): Promise<void>;
  remove(ids: readonly string[]): Promise<void>;
}

export function memoryChunks(): ChunkBackend {
  const meta = new Map<string, ChunkMeta>(), data = new Map<string, Uint8Array>();
  return {
    kind: 'memory',
    metas: async () => [...meta.values()],
    read: async (id) => data.get(id) ?? null,
    write: async (m, d) => { const id = chunkId(m); meta.set(id, m); data.set(id, d); },
    remove: async (ids) => { for (const id of ids) { meta.delete(id); data.delete(id); } },
  };
}

const STORES = { meta: 'meta', data: 'data' } as const;

/** IndexedDB: a chunk's meta and bytes are written in one transaction, so they never disagree. */
export function indexedChunks(factory: IDBFactory, cfg: StoreConfig = STORE_CONFIG): Promise<ChunkBackend> {
  return new Promise((resolve, reject) => {
    const open = factory.open(cfg.db, cfg.dbVersion);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORES.meta)) db.createObjectStore(STORES.meta);
      if (!db.objectStoreNames.contains(STORES.data)) db.createObjectStore(STORES.data);
    };
    open.onerror = () => reject(open.error ?? new Error('IndexedDB would not open'));
    open.onsuccess = () => {
      const db = open.result;
      const run = <T>(mode: IDBTransactionMode, f: (meta: IDBObjectStore, data: IDBObjectStore) => IDBRequest | void): Promise<T> => new Promise((ok, fail) => {
        const tx = db.transaction([STORES.meta, STORES.data], mode), r = f(tx.objectStore(STORES.meta), tx.objectStore(STORES.data));
        tx.oncomplete = () => ok((r ? r.result : undefined) as T);
        tx.onerror = () => fail(tx.error ?? new Error('IndexedDB failed'));
        tx.onabort = () => fail(tx.error ?? new Error('IndexedDB aborted (out of space?)'));
      });
      resolve({
        kind: 'indexeddb',
        metas: () => run<ChunkMeta[]>('readonly', (m) => m.getAll()),
        read: async (id) => { const v = await run<unknown>('readonly', (_m, d) => d.get(id)); return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null; },
        write: (meta, data) => run('readwrite', (m, d) => { const id = chunkId(meta); m.put(meta, id); d.put(data, id); }),
        remove: (ids) => run('readwrite', (m, d) => { for (const id of ids) { m.delete(id); d.delete(id); } }),
      });
    };
  });
}

// --- gzip ---------------------------------------------------------------------------------------------------------

/** Whether this browser can gzip (CompressionStream). */
export const canGzip = (): boolean => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function through(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>));
  return new Uint8Array(await out.arrayBuffer());
}
export const gzip = (b: Uint8Array): Promise<Uint8Array> => through(b, new CompressionStream('gzip'));
export const gunzip = (b: Uint8Array): Promise<Uint8Array> => through(b, new DecompressionStream('gzip'));

// --- the store ----------------------------------------------------------------------------------------------------

export interface StoreUsage {
  backend: ChunkBackend['kind'];
  /** Bytes the chunks take. */
  used: number;
  /** The budget in force (the setting, capped by the quota). */
  budget: number;
  /** The setting. */
  setting: number;
  /** What the browser reports for this site, when it does. */
  quota: number | null;
  /** Whether the browser promised not to clear the site's data under storage pressure. */
  persisted: boolean | null;
  gzip: boolean;
}

export interface PlaysStore {
  readonly backend: ChunkBackend['kind'];
  /** Store a value (as JSON, gzipped). Over budget: the oldest seasons' rows go first. Returns what was evicted. */
  put(key: ChunkKey, value: unknown): Promise<ChunkMeta[]>;
  get<T>(key: ChunkKey): Promise<T | null>;
  list(world?: string): Promise<ChunkMeta[]>;
  delete(key: ChunkKey): Promise<void>;
  usage(): Promise<StoreUsage>;
  /** Change the budget setting (bytes) and trim to it. */
  setBudget(bytes: number): Promise<ChunkMeta[]>;
}

/** Where the budget setting lives. */
export const BUDGET_KEY = 'football-game.plays.budget.v1';

export interface StoreOptions {
  backend?: ChunkBackend;
  /** Budget setting storage (tests: a stand-in). */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** The browser's storage manager (tests: a stand-in; null: none). */
  manager?: Pick<StorageManager, 'estimate' | 'persisted'> | null;
  /** Compress (default: when the browser can). */
  gzip?: boolean;
  config?: StoreConfig;
}

const text = { enc: new TextEncoder(), dec: new TextDecoder() };

export async function openPlaysStore(o: StoreOptions = {}): Promise<PlaysStore> {
  const cfg = o.config ?? STORE_CONFIG;
  let backend = o.backend;
  if (!backend) {
    try { if (typeof indexedDB !== 'undefined') backend = await indexedChunks(indexedDB, cfg); } catch { /* private mode: memory */ }
    backend ??= memoryChunks();
  }
  const b = backend;
  const storage = o.storage !== undefined ? o.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  const manager = o.manager !== undefined ? o.manager : (typeof navigator !== 'undefined' && navigator.storage ? navigator.storage : null);
  const zip = o.gzip ?? canGzip();
  const setting = (): number => { try { const v = Number(storage?.getItem(BUDGET_KEY)); return v > 0 ? v : cfg.defaultBudget; } catch { return cfg.defaultBudget; } };
  const quota = async (): Promise<number | null> => { try { return (await manager?.estimate())?.quota ?? null; } catch { return null; } };
  const budget = async (): Promise<number> => budgetFor(setting(), await quota(), cfg);
  // Writes go one at a time: each plans its eviction from what the one before left.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f, f); queue = p.catch(() => undefined); return p; };
  const trim = async (incoming: number, protect: string[]): Promise<ChunkMeta[]> => {
    const plan = planEviction(await b.metas(), await budget(), incoming, protect, cfg);
    if (plan.evict.length) await b.remove(plan.evict.map(chunkId));
    return plan.evict;
  };
  return {
    backend: b.kind,
    put: (key, value) => serial(async () => {
      const bin = value instanceof Uint8Array;
      const raw = bin ? value : text.enc.encode(JSON.stringify(value)), data = zip ? await gzip(raw) : raw, id = chunkId(key);
      const metas = await b.metas(), old = metas.find((m) => chunkId(m) === id);
      // The chunk it replaces doesn't count against the budget; the new bytes do.
      const evicted = await trim(data.length - (old?.bytes ?? 0), [id]);
      const written = metas.reduce((n, m) => Math.max(n, m.written), 0) + 1;
      await b.write({ ...key, bytes: data.length, raw: raw.length, gzip: zip, written, ...(bin ? { bin: true } : {}) }, data);
      return evicted;
    }),
    async get<T>(key: ChunkKey): Promise<T | null> {
      const id = chunkId(key), meta = (await b.metas()).find((m) => chunkId(m) === id);
      const data = meta ? await b.read(id) : null;
      if (!meta || !data) return null;
      const raw = meta.gzip ? await gunzip(data) : data;
      return (meta.bin ? raw : JSON.parse(text.dec.decode(raw))) as T;
    },
    list: async (world) => (await b.metas()).filter((m) => world === undefined || m.world === world),
    delete: (key) => serial(() => b.remove([chunkId(key)])),
    async usage() {
      const metas = await b.metas(), q = await quota();
      let persisted: boolean | null = null;
      try { persisted = manager ? await manager.persisted() : null; } catch { /* unknown */ }
      return { backend: b.kind, used: metas.reduce((n, m) => n + m.bytes, 0), budget: budgetFor(setting(), q, cfg), setting: setting(), quota: q, persisted, gzip: zip };
    },
    setBudget: (bytes) => serial(async () => {
      try { storage?.setItem(BUDGET_KEY, String(Math.round(bytes))); } catch { /* not saved: this visit only */ }
      return trim(0, []);
    }),
  };
}

/**
 * Ask the browser to keep this site's data under storage pressure (`navigator.storage.persist()`). Browsers decide
 * by their own rules (an installed app, engagement, a prompt in Firefox); the answer is shown in the Data panel.
 */
export async function askToPersist(): Promise<boolean | null> {
  try { return typeof navigator !== 'undefined' && navigator.storage?.persist ? await navigator.storage.persist() : null; } catch { return null; }
}

/** The device's store, opened once. */
let shared: Promise<PlaysStore> | null = null;
export const playsStore = (): Promise<PlaysStore> => (shared ??= openPlaysStore());
