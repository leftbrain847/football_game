/**
 * Where the insight screens read from: a league's seasons as warehouse rollups (small, every season, kept forever),
 * its season indexes on demand (one per season, for open questions), the full play rows of a season on demand (a
 * snap's page: replay and film), and the league's history (the almanac). Screens never touch storage: a host backs
 * this interface (the plays store on the device; `memorySource` from play logs, for tests, the dev page and a league
 * whose seasons are in memory; `partsSource` from stored rollups and loaders). Pure.
 */
import type { AlmanacSource } from '../almanac';
import type { Warehouse } from '../playlog';
import { buildSeasonIndex, emptyDictionary, rollupOf, type Dictionary, type SeasonIndex, type SeasonRollup } from '../warehouse';

export interface InsightSource {
  /** Seasons that have play-by-play (a rollup), ascending. */
  seasons(): number[];
  /** Every season's rollup, ascending (a few KB each: what first paint reads). */
  rollups(): readonly SeasonRollup[];
  /** The names behind every index's ids (one dictionary across seasons). */
  dictionary(): Dictionary;
  /** A season's index, loaded on demand (null: its rows are gone and it hasn't been made again). */
  index(season: number): Promise<SeasonIndex | null>;
  /** A season's full play rows, on demand (a snap's replay and film; null: gone). */
  rows(season: number): Promise<Warehouse | null>;
  /** The league's history: champions, records, leaders, the hall, the playbook lore (null: no season yet). */
  almanac(): AlmanacSource | null;
}

/** An in-memory source from each season's play log (built once; indexes and rollups held). */
export function memorySource(o: { almanac: AlmanacSource | null; logs: readonly Warehouse[] }): InsightSource {
  const dict = emptyDictionary();
  const bySeason = new Map<number, { wh: Warehouse; idx: SeasonIndex; roll: SeasonRollup }>();
  const rulesOf = (season: number) => o.almanac?.history.find((h) => h.year === season)?.rules ?? {};
  for (const wh of o.logs) {
    const idx = buildSeasonIndex(wh, dict);
    bySeason.set(idx.season, { wh, idx, roll: rollupOf(idx, dict, { rules: rulesOf(idx.season) }) });
  }
  const seasons = [...bySeason.keys()].sort((a, b) => a - b);
  const rollups = seasons.map((s) => bySeason.get(s)!.roll);
  return {
    seasons: () => seasons,
    rollups: () => rollups,
    dictionary: () => dict,
    index: async (s) => bySeason.get(s)?.idx ?? null,
    rows: async (s) => bySeason.get(s)?.wh ?? null,
    almanac: () => o.almanac,
  };
}

/** A source from already-built parts (a host that stores rollups and indexes: the plays store, a fixture file). */
export function partsSource(o: {
  almanac: AlmanacSource | null;
  rollups: readonly SeasonRollup[];
  dictionary: Dictionary;
  index?: (season: number) => Promise<SeasonIndex | null>;
  rows?: (season: number) => Promise<Warehouse | null>;
}): InsightSource {
  const rollups = [...o.rollups].sort((a, b) => a.season - b.season), seasons = rollups.map((r) => r.season);
  return {
    seasons: () => seasons,
    rollups: () => rollups,
    dictionary: () => o.dictionary,
    index: o.index ?? (async () => null),
    rows: o.rows ?? (async () => null),
    almanac: () => o.almanac,
  };
}
