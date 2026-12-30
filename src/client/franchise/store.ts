/**
 * Franchise save slots on this device: IndexedDB when the browser has it (room for many megabytes), else
 * localStorage (about 5 MB, so a slot or two), else memory only (lost on reload; the screen says so).
 *
 * Writes are corruption-safe: the new save is written beside the old one, read back and checked, and only then
 * becomes the slot's save; the one it replaces is kept as the slot's backup. Loading checks the save
 * (`readSave`) and falls back to the backup if the save is damaged.
 */
import { DEFAULT_SAVE_CONFIG, readSave, writeSave, type ReadResult, type SaveConfig, type SaveMeta } from '../../franchise';
import type { FranchiseState } from '../../franchise';
import { nextInSeason } from '../../league/myseason';
import { checkpointIn } from '../../league/store/rewind';

/** Where saves go. Async, so IndexedDB, localStorage and a test stand-in share one shape. */
export interface SaveBackend {
  kind: 'indexeddb' | 'localstorage' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const SAVE_KEYS = {
  prefix: 'fg.franchise.v1.',
  index: 'fg.franchise.v1.index',
  db: { name: 'football-game', store: 'franchise', version: 1 },
};

const keyOf = (slot: string, part: 'save' | 'next' | 'backup'): string => `${SAVE_KEYS.prefix}${slot}.${part}`;

export function memoryBackend(): SaveBackend {
  const m = new Map<string, string>();
  return {
    kind: 'memory',
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => { m.set(k, v); },
    remove: async (k) => { m.delete(k); },
  };
}

export interface KeyValueStorage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export function localBackend(s: KeyValueStorage): SaveBackend {
  return {
    kind: 'localstorage',
    get: async (k) => s.getItem(k),
    set: async (k, v) => { s.setItem(k, v); },
    remove: async (k) => { s.removeItem(k); },
  };
}

/** IndexedDB, one object store of strings. Rejects if the browser has none or refuses (private mode). */
export function indexedDbBackend(factory: IDBFactory): Promise<SaveBackend> {
  return new Promise((resolve, reject) => {
    const req = factory.open(SAVE_KEYS.db.name, SAVE_KEYS.db.version);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(SAVE_KEYS.db.store)) req.result.createObjectStore(SAVE_KEYS.db.store); };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB would not open'));
    req.onsuccess = () => {
      const db = req.result;
      const run = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> => new Promise((ok, fail) => {
        const tx = db.transaction(SAVE_KEYS.db.store, mode), r = f(tx.objectStore(SAVE_KEYS.db.store));
        tx.oncomplete = () => ok(r.result as T);
        tx.onerror = () => fail(tx.error ?? new Error('IndexedDB write failed'));
        tx.onabort = () => fail(tx.error ?? new Error('IndexedDB write aborted'));
      });
      resolve({
        kind: 'indexeddb',
        get: async (k) => { const v = await run<unknown>('readonly', (s) => s.get(k)); return typeof v === 'string' ? v : null; },
        set: async (k, v) => { await run('readwrite', (s) => s.put(v, k)); },
        remove: async (k) => { await run('readwrite', (s) => s.delete(k)); },
      });
    };
  });
}

/** The best backend this browser offers. */
export async function openSaves(): Promise<SaveBackend> {
  try { if (typeof indexedDB !== 'undefined') return await indexedDbBackend(indexedDB); } catch { /* fall through */ }
  try { if (typeof localStorage !== 'undefined') { localStorage.getItem(SAVE_KEYS.index); return localBackend(localStorage); } } catch { /* fall through */ }
  return memoryBackend();
}

export interface SlotEntry {
  slot: string;
  meta: SaveMeta;
  /** What a season part played has next (`nextInSeason`; the file's own clock stays in preseason through it); absent: none is. */
  next?: string;
}

/** The save list (newest first). A damaged list reads as empty; the saves themselves are untouched. */
export async function listSlots(b: SaveBackend): Promise<SlotEntry[]> {
  try {
    const raw: unknown = JSON.parse((await b.get(SAVE_KEYS.index)) ?? '[]');
    return Array.isArray(raw) ? raw.filter((e): e is SlotEntry => !!e && typeof e.slot === 'string' && typeof e.meta === 'object') : [];
  } catch { return []; }
}

async function writeIndex(b: SaveBackend, list: SlotEntry[]): Promise<void> {
  await b.set(SAVE_KEYS.index, JSON.stringify(list));
}

/** A slot id not in use: `s1`, `s2`… */
export function freeSlot(list: SlotEntry[], cfg: SaveConfig = DEFAULT_SAVE_CONFIG): string | null {
  for (let i = 1; i <= cfg.maxSlots; i++) if (!list.some((e) => e.slot === `s${i}`)) return `s${i}`;
  return null;
}

/**
 * The name a save goes under: a slot that has one keeps it (a file named when it was made, a rewound one say, isn't
 * renamed to its team by the saves that follow); a new slot takes `name`.
 */
export const slotName = (list: readonly SlotEntry[], slot: string, name: string): string => list.find((e) => e.slot === slot)?.meta.name || name;

/**
 * Save a franchise into a slot (a new slot if `slot` is null and one is free). Returns the slot. Throws with a
 * readable message if storage is full or the written save doesn't read back. An existing slot keeps its name
 * (`slotName`); `name` names a new one.
 */
export async function saveFranchise(b: SaveBackend, slot: string | null, state: FranchiseState, name: string, savedAt: string, cfg: SaveConfig = DEFAULT_SAVE_CONFIG): Promise<string> {
  const list = await listSlots(b);
  const id = slot ?? freeSlot(list, cfg);
  if (!id) throw new Error(`All ${cfg.maxSlots} save slots are full: delete one first.`);
  const text = writeSave(state, slotName(list, id, name), savedAt, cfg);
  try {
    await b.set(keyOf(id, 'next'), text);
    const check = readSave((await b.get(keyOf(id, 'next'))) ?? '', cfg);
    if (!check.ok) throw new Error(`The save didn't read back (${check.error})`);
    const old = await b.get(keyOf(id, 'save'));
    if (old !== null) await b.set(keyOf(id, 'backup'), old);
    await b.set(keyOf(id, 'save'), text);
    await b.remove(keyOf(id, 'next'));
    const year = checkpointIn(state);
    await writeIndex(b, [{ slot: id, meta: check.meta, ...(year ? { next: nextInSeason(year.season) } : {}) }, ...list.filter((e) => e.slot !== id)]);
  } catch (e) {
    await b.remove(keyOf(id, 'next')).catch(() => undefined);
    const quota = e instanceof Error && /quota/i.test(`${e.name} ${e.message}`);
    throw new Error(quota ? 'This device is out of room for saves (try deleting a slot, or export instead).' : (e as Error).message);
  }
  return id;
}

/** Load a slot: its save, or its backup if the save is damaged (`notes` says so). */
export async function loadFranchise(b: SaveBackend, slot: string, cfg: SaveConfig = DEFAULT_SAVE_CONFIG): Promise<ReadResult> {
  const main = readSave((await b.get(keyOf(slot, 'save'))) ?? '', cfg);
  if (main.ok) return main;
  const backup = readSave((await b.get(keyOf(slot, 'backup'))) ?? '', cfg);
  if (backup.ok) return { ...backup, notes: [`The latest save was damaged (${main.error}); loaded the one before it.`, ...backup.notes] };
  return main;
}

/** The slot's save text, for export (null if empty). */
export const exportSlot = (b: SaveBackend, slot: string): Promise<string | null> => b.get(keyOf(slot, 'save'));

export async function deleteSlot(b: SaveBackend, slot: string): Promise<SlotEntry[]> {
  for (const part of ['save', 'next', 'backup'] as const) await b.remove(keyOf(slot, part));
  const list = (await listSlots(b)).filter((e) => e.slot !== slot);
  await writeIndex(b, list);
  return list;
}
