/**
 * Recall a play from the plays store (src/league/store/recall.ts does the work): the keep chunk, else the season's
 * rows, else its snapshot re-simmed on this thread up to the play, yielding to the page between games. The seen list
 * for "Worth a look" lives here too (localStorage).
 */
import { DEFAULT_WORTH_CONFIG, markSeen, recallPlay, type KeptPlays, type PackedWarehouse, type PlayKey, type RecallOptions, type RecalledPlay, type RecallParts } from '../../league';
import { lineageWorlds, worldForSeason, type PlaysLineage } from '../../league/store/chunks';
import { getSnapshot } from './snapshots';
import type { PlaysStore } from './store';

/** The store's parts along a file's lineage. */
export function storeRecallParts(store: PlaysStore, lineage: PlaysLineage): RecallParts {
  return {
    keep: (season) => store.get<KeptPlays>({ world: worldForSeason(lineage, season), kind: 'keep', season }),
    rows: (season) => store.get<PackedWarehouse>({ world: worldForSeason(lineage, season), kind: 'rows', season }),
    snapshot: (season) => getSnapshot(store, lineage, season),
  };
}

const yieldToPage = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Any play of the file, exactly as it played out. */
export const recallFromStore = (store: PlaysStore, lineage: PlaysLineage, key: PlayKey, o: RecallOptions = {}): Promise<RecalledPlay> =>
  recallPlay(storeRecallParts(store, lineage), key, { pause: yieldToPage, ...o });

/** Every keep chunk of the file (its own seasons and its parents' before it began). */
export async function keptAlong(store: PlaysStore, lineage: PlaysLineage): Promise<KeptPlays[]> {
  const out: KeptPlays[] = [];
  for (const w of lineageWorlds(lineage)) {
    for (const m of (await store.list(w.world)).filter((c) => c.kind === 'keep' && c.season >= w.from && c.season < w.before)) {
      const k = await store.get<KeptPlays>({ world: w.world, kind: 'keep', season: m.season });
      if (k) out.push(k);
    }
  }
  return out;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
const storage = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

/** Plays the player has opened (`playKeyId`s). */
export function seenPlays(s: Storage | null = storage(), key = DEFAULT_WORTH_CONFIG.seenKey): string[] {
  try { const v = JSON.parse(s?.getItem(key) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
}

export function noteSeen(k: PlayKey, s: Storage | null = storage(), key = DEFAULT_WORTH_CONFIG.seenKey): void {
  try { s?.setItem(key, JSON.stringify(markSeen(seenPlays(s, key), k))); } catch { /* full or private: the list just forgets */ }
}
