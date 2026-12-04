/**
 * Seasons in the plays store: what the league sim writes when a season ends (its snapshot, then its rows), and a
 * season out to a file or in from one. The decisions are pure (src/league/store/); this file moves bytes.
 */
import { playsCsv, readSeasonExport, seasonExport, exportName, EXPORT_FORMAT, unpackWarehouse, type PackedWarehouse, type SeasonExport, type SeasonSnapshot } from '../../league';
import type { ChunkMeta } from '../../league/store/chunks';
import type { PlaysStore } from './store';

/** A finished season into the store: the snapshot first (kept forever), then the rows (evictable). */
export async function recordSeason(store: PlaysStore, world: string, s: { snapshot: SeasonSnapshot; rows: PackedWarehouse }): Promise<ChunkMeta[]> {
  const season = s.snapshot.season;
  const a = await store.put({ world, kind: 'snapshot', season }, s.snapshot);
  const b = await store.put({ world, kind: 'rows', season }, s.rows);
  return [...a, ...b];
}

/** One season as an export file (rows if the device still has them). Null when the store has neither part. */
export async function exportSeason(store: PlaysStore, world: string, season: number): Promise<SeasonExport | null> {
  const [rows, snapshot] = await Promise.all([store.get<PackedWarehouse>({ world, kind: 'rows', season }), store.get<SeasonSnapshot>({ world, kind: 'snapshot', season })]);
  return rows || snapshot ? seasonExport(world, season, rows, snapshot) : null;
}

/** A file in: checked, then its parts stored under the league and season it names. */
export async function importSeason(store: PlaysStore, textOf: string): Promise<{ ok: true; world: string; season: number } | { ok: false; error: string }> {
  let parsed: unknown;
  try { parsed = JSON.parse(textOf); } catch { return { ok: false, error: 'That file isn\'t a plays file.' }; }
  const r = readSeasonExport(parsed);
  if (!r.ok) return r;
  const e = r.value;
  if (e.snapshot) await store.put({ world: e.world, kind: 'snapshot', season: e.season }, e.snapshot);
  if (e.rows) await store.put({ world: e.world, kind: 'rows', season: e.season }, e.rows);
  return { ok: true, world: e.world, season: e.season };
}

/** Hand the player a file (an object URL on a link, clicked; CSP 'self' allows blob: downloads, no request is made). */
export function download(name: string, body: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export const downloadSeason = (e: SeasonExport): void => download(exportName(e), JSON.stringify(e), EXPORT_FORMAT.mime);

/** The season's plays as CSV (rows needed). */
export function downloadCsv(e: SeasonExport): boolean {
  if (!e.rows) return false;
  download(`${e.world}-season-${e.season}.plays.csv`, playsCsv(unpackWarehouse(e.rows)), 'text/csv');
  return true;
}
