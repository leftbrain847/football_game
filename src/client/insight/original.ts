/**
 * The file a rewound file came from, as an insight source (for "Compare with the original"): its seasons from the
 * plays store along its own lineage (`storeParts`), its standings from its save when it is still in a slot, else from
 * the history its stored snapshots carry. Bytes only; the comparison is pure (src/league/insight/whatif.ts).
 */
import { partsSource, seasonLinesOf, simVocabulary, type InsightSource } from '../../league/insight';
import type { AlmanacSource } from '../../league/almanac';
import type { SeasonSummary } from '../../league/history';
import { adaptTold, leagueOf } from '../../league/saved';
import { lineageOf, lineageWorlds, type PlaysLineage } from '../../league/store/chunks';
import { listSlots, loadFranchise, openSaves, type SaveBackend } from '../franchise/store';
import { storeParts } from '../plays/source';
import { getSnapshot } from '../plays/snapshots';
import type { PlaysStore } from '../plays/store';

/** The saved file whose own seasons live under `world` (null: none of the slots). */
async function savedFile(saves: SaveBackend, world: string): Promise<{ almanac: AlmanacSource; name: string } | null> {
  for (const e of await listSlots(saves)) {
    const r = await loadFranchise(saves, e.slot).catch(() => null);
    if (!r?.ok || lineageOf(r.state).world !== world) continue;
    const l = leagueOf(r.state);
    if (!l) continue;
    return { almanac: { franchise: r.state, history: l.history, hall: l.hall, adapt: adaptTold(r.state) }, name: e.meta.name };
  }
  return null;
}

/** Season summaries from the snapshots stored along a lineage (each carries its newest seasons' history). */
async function snapshotHistory(store: PlaysStore, lineage: PlaysLineage, from: number): Promise<SeasonSummary[]> {
  const seen = new Map<number, SeasonSummary>();
  for (const w of lineageWorlds(lineage)) {
    const seasons = (await store.list(w.world)).filter((c) => c.kind === 'snapshot' && c.season > from && c.season >= w.from && c.season < w.before).map((c) => c.season);
    for (const s of seasons) {
      const snap = await getSnapshot(store, lineage, s).catch(() => null);
      for (const h of snap?.world.history ?? []) if (h.year >= from && !seen.has(h.year)) seen.set(h.year, h);
    }
  }
  return [...seen.values()].sort((a, b) => a.year - b.year);
}

/** The original file as a source (null: the store has none of its seasons). */
export async function originalSource(store: PlaysStore, parent: PlaysLineage, from: number, o: { saves?: SaveBackend } = {}): Promise<InsightSource | null> {
  const parts = await storeParts(store, parent);
  if (!parts.rollups.some((r) => r.season >= from)) return null;
  const saved = await savedFile(o.saves ?? (await openSaves()), parent.world).catch(() => null);
  const history = saved ? saved.almanac.history : await snapshotHistory(store, parent, from);
  return partsSource({
    id: parent.world, label: saved ? `The original (${saved.name})` : 'The original', vocabulary: simVocabulary(saved?.almanac ?? null),
    rollups: parts.rollups, dictionary: parts.dictionary, seasonLines: seasonLinesOf(history), index: parts.index, rows: parts.rows, playerSeasons: parts.playerSeasons,
    almanac: saved?.almanac ?? null,
  });
}
