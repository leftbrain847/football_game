/**
 * Snapshots in the plays store (format 3, src/league/store/snapcodec.ts): written as the season's body plus its new
 * shared parts (programs, books, people, blobs), read back whole along a file's lineage. Older snapshots (JSON, v1
 * and v2) read as they are. Bytes only; the decisions are pure.
 */
import {
  booksOf, bookSeasons, decodeSnapshot, encodeSnapshot, isEncodedSnapshot, needsOf,
  type CodecMemory, type SeasonBooks, type SeasonSnapshot, type SnapshotParts,
} from '../../league';
import type { BookEntry } from '../../league/adapt/staff';
import type { PlayProgram } from '../../league/adapt/program';
import { worldForSeason, type ChunkMeta, type PlaysLineage } from '../../league/store/chunks';
import type { PlaysStore } from './store';

/** The `codec` chunk sits at this season (one per league). */
export const CODEC_SEASON = 0;

/** Store a season's snapshot under `world`: its shared parts first (kept forever), then the body. */
export async function putSnapshot(store: PlaysStore, world: string, snap: SeasonSnapshot): Promise<ChunkMeta[]> {
  const memory = await store.get<CodecMemory>({ world, kind: 'codec', season: CODEC_SEASON });
  const e = encodeSnapshot(snap, memory?.v === 1 ? memory : null);
  const out: ChunkMeta[] = [];
  const season = e.season;
  if (Object.keys(e.programs).length) out.push(...await store.put({ world, kind: 'programs', season }, e.programs));
  if (Object.keys(e.blobs).length) out.push(...await store.put({ world, kind: 'blobs', season }, e.blobs));
  if (Object.keys(e.people).length) out.push(...await store.put({ world, kind: 'people', season }, e.people));
  out.push(...await store.put({ world, kind: 'books', season }, e.books));
  out.push(...await store.put({ world, kind: 'snapshot', season }, e.body));
  out.push(...await store.put({ world, kind: 'codec', season: CODEC_SEASON }, e.memory));
  return out;
}

/** Shared chunks of one kind, by season, read along the lineage. */
async function load<T>(store: PlaysStore, lineage: PlaysLineage, kind: 'programs' | 'blobs' | 'people', seasons: readonly number[]): Promise<Record<number, T>> {
  const out: Record<number, T> = {};
  for (const s of seasons) { const v = await store.get<T>({ world: worldForSeason(lineage, s), kind, season: s }); if (v) out[s] = v; }
  return out;
}

/** A season's snapshot as it was taken (null: none stored, or thinned away). */
export async function getSnapshot(store: PlaysStore, lineage: PlaysLineage, season: number): Promise<SeasonSnapshot | null> {
  const world = worldForSeason(lineage, season);
  const v = await store.get<unknown>({ world, kind: 'snapshot', season });
  if (!v) return null;
  if (!isEncodedSnapshot(v)) return v as SeasonSnapshot;
  const need = needsOf(v);
  const books = await store.get<SeasonBooks>({ world, kind: 'books', season: need.books });
  if (!books) throw new Error(`The ${season} playbooks are missing.`);
  const parts: SnapshotParts = {
    books,
    programs: await load(store, lineage, 'programs', need.programs),
    blobs: await load(store, lineage, 'blobs', need.blobs),
    people: await load(store, lineage, 'people', need.people),
  };
  return decodeSnapshot(v, parts);
}

/** A stored snapshot's season and regular-season weeks, without decoding it (null: none). */
export async function snapshotHead(store: PlaysStore, lineage: PlaysLineage, season: number): Promise<{ season: number; weeks: number; v: number } | null> {
  const v = await store.get<unknown>({ world: worldForSeason(lineage, season), kind: 'snapshot', season });
  if (!v) return null;
  if (isEncodedSnapshot(v)) { const n = needsOf(v); return { season: n.season, weeks: n.weeks, v: 3 }; }
  const s = v as SeasonSnapshot;
  return { season: s.season, weeks: s.config.calendar.regularSeasonWeeks, v: s.v };
}

/** Every team's playbook in `season`, from its `books` chunk (null: the season wasn't stored with books). */
export async function getBooks(store: PlaysStore, lineage: PlaysLineage, season: number): Promise<Record<string, BookEntry[]> | null> {
  const books = await store.get<SeasonBooks>({ world: worldForSeason(lineage, season), kind: 'books', season });
  if (!books) return null;
  return booksOf(books, await load<Record<string, PlayProgram>>(store, lineage, 'programs', bookSeasons(books)));
}
