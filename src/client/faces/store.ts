/**
 * The portrait cache on this device: IndexedDB (pictures as WebP blobs with when each was last used), or memory when
 * the browser has no IndexedDB. A full cache drops its least recently used pictures (plan.ts `evictions`).
 */
import { FACE_UI, evictions } from './plan';

export interface FaceStore {
  get(key: string): Promise<Blob | null>;
  put(key: string, blob: Blob): Promise<void>;
}

interface Row { key: string; blob: Blob; used: number }

const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export function memoryFaceStore(): FaceStore {
  const m = new Map<string, Row>(); let tick = 0;
  return {
    get: async (k) => { const r = m.get(k); if (!r) return null; r.used = ++tick; return r.blob; },
    put: async (k, blob) => { m.set(k, { key: k, blob, used: ++tick }); for (const d of evictions([...m.values()].map((r) => [r.key, r.used] as const))) m.delete(d); },
  };
}

export async function indexedFaceStore(db = FACE_UI.db): Promise<FaceStore> {
  const open = indexedDB.open(db.name, db.version);
  open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains(db.store)) open.result.createObjectStore(db.store, { keyPath: 'key' }); };
  const idb = await req(open);
  const tx = (mode: IDBTransactionMode) => idb.transaction(db.store, mode).objectStore(db.store);
  let puts = 0;
  return {
    async get(key) {
      const row = (await req(tx('readonly').get(key))) as Row | undefined;
      if (!row) return null;
      void req(tx('readwrite').put({ ...row, used: Date.now() })).catch(() => undefined);
      return row.blob;
    },
    async put(key, blob) {
      await req(tx('readwrite').put({ key, blob, used: Date.now() }));
      // now and then, trim to the cap (reading every key's use time is cheap next to a render)
      if (++puts % 50 === 0) {
        const rows = (await req(tx('readonly').getAll())) as Row[];
        const s = tx('readwrite'); for (const k of evictions(rows.map((r) => [r.key, r.used] as const))) s.delete(k);
      }
    },
  };
}

/** IndexedDB when it opens, else memory. */
export async function openFaceStore(): Promise<FaceStore> {
  try { if (typeof indexedDB !== 'undefined') return await indexedFaceStore(); } catch { /* private mode, blocked: fall through */ }
  return memoryFaceStore();
}
