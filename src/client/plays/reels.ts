/**
 * Reels on this device (#241 item 6; the model is src/league/store/reels.ts): one `reel` chunk per reel in the plays
 * store, under the league's first world, keyed by the reel's id. Never evicted (not an evictable kind); counted in the
 * store's bytes like any chunk. Out to a `.reels.json` file and in from one (checked, given new ids, never replacing).
 */
import {
  createReel, importReels, readReelsExport, readStoredReel, reelsExport, REELS_FORMAT, type Reel,
} from '../../league/store/reels';
import { download } from './seasons';
import type { PlaysStore } from './store';

/** What a screen does with a league's reels. */
export interface ReelShelf {
  /** Every reel, oldest first (a damaged chunk is left out). */
  list(): Promise<Reel[]>;
  get(id: number): Promise<Reel | null>;
  /** Every stored reel id, readable or not (a new id never lands on a damaged chunk). */
  ids(): Promise<number[]>;
  /** A new empty reel, stored, its id after every stored one. */
  create(name: string): Promise<Reel>;
  /** Store a reel as it is now (new or changed). */
  save(r: Reel): Promise<void>;
  remove(id: number): Promise<void>;
  /** A reels file's text in: its reels added after this shelf's. */
  importText(text: string): Promise<{ ok: true; added: Reel[] } | { ok: false; error: string }>;
  /** Every reel as a file (the browser's download). */
  exportAll(): Promise<number>;
}

export function reelShelf(store: PlaysStore, world: string): ReelShelf {
  const key = (id: number) => ({ world, kind: 'reel' as const, season: id });
  const ids = async (): Promise<number[]> => (await store.list(world)).filter((m) => m.kind === 'reel').map((m) => m.season).sort((a, b) => a - b);
  const get = async (id: number): Promise<Reel | null> => readStoredReel(await store.get<unknown>(key(id)), id);
  const list = async (): Promise<Reel[]> => {
    const out: Reel[] = [];
    for (const id of await ids()) { const r = await get(id); if (r) out.push(r); }
    return out;
  };
  return {
    list,
    get,
    ids,
    async create(name) { const r = createReel(await ids(), name); await store.put(key(r.id), r); return r; },
    async save(r) { await store.put(key(r.id), r); },
    async remove(id) { await store.delete(key(id)); },
    async importText(text) {
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { return { ok: false, error: 'That file isn\'t a reels file.' }; }
      const r = readReelsExport(parsed);
      if (!r.ok) return r;
      const added = importReels(await ids(), r.reels);
      for (const x of added) await store.put(key(x.id), x);
      return { ok: true, added };
    },
    async exportAll() {
      const reels = await list();
      download(`${world}${REELS_FORMAT.extension}`, JSON.stringify(reelsExport(reels)), REELS_FORMAT.mime);
      return reels.length;
    },
  };
}
