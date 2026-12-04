/**
 * Seasons in the plays store: what the league sim writes when a season ends (its snapshot, then its rows), and a
 * season out to a file or in from one. The decisions are pure (src/league/store/); this file moves bytes.
 */
import {
  playsCsv, readSeasonExport, seasonExport, exportName, EXPORT_FORMAT, newDigestState, packWarehouse, unpackWarehouse,
  type LeagueDigestState, type PackedWarehouse, type SeasonExport, type SeasonSnapshot, type WeekPart,
} from '../../league';
import { partOf, partSeason, type ChunkMeta } from '../../league/store/chunks';
import type { PlayerWeek } from '../../league/warehouse';
import type { SimSink } from '../league/sim';
import type { PlaysStore } from './store';

/** The one `dict` chunk of a league sits at this season (there's one per league, grown each season). */
export const DICT_SEASON = 0;

/** A stored week of a year in progress: its log packed, its player rows as they are. */
interface StoredPart { week: number; log: PackedWarehouse; rows: PlayerWeek[] }

/**
 * The league sim's sink into the store (src/client/league/sim.ts): snapshots as seasons begin, each week of a year in
 * progress as a `part` (so a stopped year resumes with every row), and at the season's end its digest: rows and
 * weeks (evictable), index, rollup, kept plays and player lines (kept forever), and the league's dict state. The
 * season's parts go once its digest is stored.
 */
export function playsSink(store: PlaysStore, world: string): SimSink {
  return {
    async state() { return (await store.get<LeagueDigestState>({ world, kind: 'dict', season: DICT_SEASON })) ?? newDigestState(); },
    async lastSnapshot() {
      const s = (await store.list(world)).filter((c) => c.kind === 'snapshot').map((c) => c.season);
      return s.length ? Math.max(...s) : null;
    },
    async snapshot(s) { await store.put({ world, kind: 'snapshot', season: s.season }, s); },
    async week(year, p) { await store.put({ world, kind: 'part', season: partSeason(year, p.week) }, { week: p.week, log: packWarehouse(p.log), rows: p.rows } satisfies StoredPart); },
    async parts(year) {
      const ids = (await store.list(world)).filter((c) => c.kind === 'part' && partOf(c.season).year === year);
      const out: WeekPart[] = [];
      for (const c of ids) {
        const p = await store.get<StoredPart>({ world, kind: 'part', season: c.season });
        if (p) out.push({ week: p.week, log: unpackWarehouse(p.log), rows: p.rows });
      }
      return out.sort((a, b) => a.week - b.week);
    },
    async season(d) {
      const season = d.season;
      // What must stay first, then what may be evicted, then the league's state, then the year's parts go.
      for (const [kind, value] of [['index', d.index], ['rollup', d.rollup], ['keep', d.keep], ['lines', d.lines], ['rows', d.rows], ['weeks', d.weeks]] as const) await store.put({ world, kind, season }, value);
      await store.put({ world, kind: 'dict', season: DICT_SEASON }, d.state);
      for (const c of await store.list(world)) if (c.kind === 'part' && partOf(c.season).year === season) await store.delete({ world, kind: 'part', season: c.season });
    },
  };
}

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
