/**
 * The league on this device as an insight source, read from the plays store (src/client/plays/store.ts): each
 * season's rollup is a few KB kept for good (`rollup` chunks, never evicted), so the front page paints from those
 * alone; a season's index is built from its rows when a question needs it (kept in memory), and its rows are read
 * for a snap's film. A season whose rows are stored but whose rollup isn't yet gets one built and stored once.
 */
import { unpackWarehouse, type AlmanacSource, type PackedWarehouse, type Warehouse } from '../../league';
import { partsSource, simVocabulary, seasonLinesOf, type InsightSource, type SeasonNames } from '../../league/insight';
import { buildSeasonIndex, emptyDictionary, idOf, rollupOf, type SeasonIndex, type SeasonRollup } from '../../league/warehouse';
import type { PlaysStore } from '../plays/store';
import { storeParts } from '../plays/source';
import { lineageOf } from '../../league/store/chunks';
import { recallFromStore } from '../plays/recall';

export const STORE_SOURCE = {
  /** Seasons of full rows held in memory at once (films). */
  rowsHeld: 2,
};

const isRollup = (x: unknown): x is SeasonRollup => !!x && typeof x === 'object' && (x as SeasonRollup).v === 1 && typeof (x as SeasonRollup).season === 'number' && !!(x as SeasonRollup).cubes;

export async function storeSource(store: PlaysStore, world: string, almanac: AlmanacSource | null, o: { label?: string } = {}): Promise<InsightSource> {
  const metas = await store.list(world);
  const has = (kind: string) => new Set(metas.filter((m) => m.kind === kind).map((m) => m.season));
  const rowSeasons = has('rows'), rollSeasons = has('rollup');
  const dict = emptyDictionary(), indexes = new Map<number, SeasonIndex>(), held = new Map<number, Warehouse>();
  const rulesOf = (season: number) => almanac?.history.find((h) => h.year === season)?.rules ?? {};

  const rowsOf = async (season: number): Promise<Warehouse | null> => {
    const hit = held.get(season);
    if (hit) return hit;
    if (!rowSeasons.has(season)) return null;
    const packed = await store.get<PackedWarehouse>({ world, kind: 'rows', season });
    if (!packed) return null;
    const wh = unpackWarehouse(packed);
    held.set(season, wh);
    while (held.size > STORE_SOURCE.rowsHeld) held.delete(held.keys().next().value!);
    return wh;
  };
  const namesOf = async (season: number): Promise<SeasonNames | null> => {
    const packed = rowSeasons.has(season) ? await store.get<PackedWarehouse>({ world, kind: 'rows', season }) : null;
    return packed ? { games: packed.dims.games, programs: packed.dims.programs } : null;
  };
  const indexOf = async (season: number): Promise<SeasonIndex | null> => {
    const hit = indexes.get(season);
    if (hit) return hit;
    const wh = await rowsOf(season);
    if (!wh) return null;
    const idx = buildSeasonIndex(wh, dict, { season });
    indexes.set(season, idx);
    return idx;
  };

  const rollups: SeasonRollup[] = [];
  for (const s of [...rollSeasons].sort((a, b) => a - b)) {
    const r = await store.get<unknown>({ world, kind: 'rollup', season: s });
    if (isRollup(r)) rollups.push(r);
  }
  // Seasons with rows but no rollup yet: build it now (once), and keep it.
  for (const s of [...rowSeasons].filter((x) => !rollups.some((r) => r.season === x)).sort((a, b) => a - b)) {
    const idx = await indexOf(s);
    if (!idx) continue;
    const r = rollupOf(idx, dict, { rules: rulesOf(s) });
    rollups.push(r);
    await store.put({ world, kind: 'rollup', season: s }, r);
  }
  rollups.sort((a, b) => a.season - b.season);
  // Every name the rollups use gets its id up front, so questions the rollups answer can filter by id.
  for (const r of rollups) {
    for (const k of Object.keys(r.cubes.family)) idOf(dict, 'families', k);
    for (const k of Object.keys(r.cubes.call)) idOf(dict, 'calls', k);
    for (const k of [...Object.keys(r.cubes.off), ...Object.keys(r.cubes.def)]) idOf(dict, 'teams', k);
  }
  return partsSource({
    id: world, label: o.label ?? 'Your league', vocabulary: simVocabulary(almanac), rollups, dictionary: dict,
    seasonLines: seasonLinesOf(almanac?.history ?? []), index: indexOf, rows: rowsOf, names: namesOf, almanac,
  });
}

/**
 * The league a franchise has open, as an insight source: the plays store's digest (rollups, indexes, player lines and
 * rows, read along the file's lineage, src/client/plays/source.ts) when the sim stored one; else, for seasons stored
 * before digests, `storeSource` over their rows.
 */
export async function leagueSource(store: PlaysStore, f: { seed: number; extra?: Record<string, unknown> }, almanac: AlmanacSource | null, o: { label?: string } = {}): Promise<InsightSource> {
  const lineage = lineageOf(f);
  const parts = await storeParts(store, lineage);
  if (!parts.rollups.length) return storeSource(store, lineage.world, almanac, o);
  return partsSource({
    id: lineage.world, label: o.label ?? 'Your league', vocabulary: simVocabulary(almanac), rollups: parts.rollups, dictionary: parts.dictionary,
    seasonLines: seasonLinesOf(almanac?.history ?? []), index: parts.index, rows: parts.rows, names: parts.names, playerSeasons: parts.playerSeasons, almanac,
    recall: (key, onProgress) => recallFromStore(store, lineage, key, onProgress ? { onProgress } : {}),
  });
}
