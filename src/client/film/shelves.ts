/**
 * The reel shelves (docs/decisions/reels.md): one device-wide shelf (`device`, not tied to any league) beside the
 * shelves leagues already keep their reels on. A reel is addressed by its shelf's id and its own, since ids repeat
 * across shelves. No DOM.
 */
import type { Reel } from '../../league/store/reels';
import { reelShelf, type ReelShelf } from '../plays/reels';
import { playsStore, type PlaysStore } from '../plays/store';

/** The world key of the device's own shelf (no league's world is called this). */
export const DEVICE_WORLD = 'device';

export const SHELF_WORDS = {
  device: 'On this device',
  league: 'From a league',
  thisLeague: 'This league',
};

export interface Shelf { id: string; label: string; reels: ReelShelf }

/** A shelf over the device's plays store, which opens on first use. */
export function lazyShelf(world: string, store: () => Promise<PlaysStore> = playsStore): ReelShelf {
  const on = async (): Promise<ReelShelf> => reelShelf(await store(), world);
  return {
    list: async () => (await on()).list(),
    get: async (id) => (await on()).get(id),
    ids: async () => (await on()).ids(),
    create: async (name) => (await on()).create(name),
    save: async (r) => (await on()).save(r),
    remove: async (id) => (await on()).remove(id),
    importText: async (t) => (await on()).importText(t),
    exportAll: async () => (await on()).exportAll(),
  };
}

export const deviceShelf = (store: () => Promise<PlaysStore> = playsStore): Shelf =>
  ({ id: DEVICE_WORLD, label: SHELF_WORDS.device, reels: lazyShelf(DEVICE_WORLD, store) });

export interface ShelvesOptions {
  store?: () => Promise<PlaysStore>;
  /** The open league's shelf (inside a franchise), and what to call it. */
  own?: { world: string; label?: string };
  /** A league's name for its world, when the host knows it. */
  leagueName?: (world: string) => string | undefined;
}

/** The device's shelf, the open league's, then every other league shelf that holds a reel. */
export async function allShelves(o: ShelvesOptions = {}): Promise<Shelf[]> {
  const open = o.store ?? playsStore, store = await open();
  const worlds = [...new Set((await store.list()).filter((m) => m.kind === 'reel').map((m) => m.world))].sort();
  const out: Shelf[] = [deviceShelf(open)];
  const own = o.own?.world;
  if (own && own !== DEVICE_WORLD) out.push({ id: own, label: o.own!.label ?? o.leagueName?.(own) ?? SHELF_WORDS.thisLeague, reels: reelShelf(store, own) });
  for (const w of worlds) if (w !== DEVICE_WORLD && w !== own) out.push({ id: w, label: o.leagueName?.(w) ?? SHELF_WORDS.league, reels: reelShelf(store, w) });
  return out;
}

export interface ListedReel { shelf: Shelf; reel: Reel }

/** Every reel on these shelves, shelf by shelf. */
export async function listReels(shelves: readonly Shelf[]): Promise<ListedReel[]> {
  const out: ListedReel[] = [];
  for (const shelf of shelves) for (const reel of await shelf.reels.list()) out.push({ shelf, reel });
  return out;
}
