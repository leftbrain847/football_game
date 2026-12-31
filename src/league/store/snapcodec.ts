/**
 * Season snapshots as the plays store keeps them (format 3), pure. A snapshot is mostly what the season before
 * already had, so it is stored as the season's new parts plus references to old ones:
 * - `programs`: every play program by content hash, in the chunk of the season it was first stored (every version
 *   kept, never evicted). Books and the lore point at them.
 * - `books`: each team's playbook that season (its entries as they are, the program as a reference), one chunk a
 *   season, never evicted: any season's playbooks come back even when its snapshot has been thinned (`booksOf`).
 * - `people`: what never changes about a player (name, birth year, height, hand, school, potential, curve,
 *   personality, traits, draft), stored once, in the chunk of the season he first appeared.
 * - `blobs`: any other part at least `SNAPSHOT_CODEC.minBytes` long, by content hash (Merkle: a part's hash is
 *   taken after its own big parts are references), so a staff's film the whole league shares, a season of history,
 *   the league's teams… are stored once and reused by every later snapshot that has them unchanged.
 * - the snapshot's own body: the rest, with the players and the staffs' beliefs as column tables (numbers bit-packed,
 *   exact: a column is scaled only when every value comes back the same).
 * Decoding gives back the snapshot exactly (key order included: the sim iterates objects).
 *
 * References carry the season whose chunk holds them (`[season, hash]`), so a reader loads only what it needs
 * (`needsOf`). The encoder remembers what is already stored (`CodecMemory`, from the snapshot before); anything it
 * doesn't know is stored again under this season (never wrong, only bigger).
 */
import type { PlayProgram } from '../adapt/program';
import type { BookEntry } from '../adapt/staff';
import type { AdaptState } from '../adapt/learn';
import { adaptInUse } from '../learning/state';
import { ByteReader, ByteWriter, readColumn, readJson, writeColumn, writeJson } from '../warehouse/bits';
import type { SeasonSnapshot } from './season_log';

export const SNAPSHOT_CODEC = {
  format: 3,
  /** Parts at least this long (JSON characters) are stored by hash. */
  minBytes: 1024,
  /** A player's fields that never change: stored once in `people`. */
  personFields: ['firstName', 'lastName', 'birthYear', 'heightIn', 'handedness', 'origin', 'potential', 'devCurve', 'personality', 'traits', 'draft'] as readonly string[],
  /** Number columns are scaled by the first of these that brings every value back exactly. */
  scales: [1, 10, 100, 1000, 10000] as readonly number[],
};
export type SnapshotCodecConfig = typeof SNAPSHOT_CODEC;

type Ref = [number, string];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A 64-bit content hash (two FNV-1a passes) as 16 hex digits. */
export function hash64(s: string): string {
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a ^= c; a = Math.imul(a, 0x01000193); b ^= c; b = Math.imul(b, 0x01000193) ^ (b >>> 13); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** What the store already holds, as the encoder knows it: hash (or player id) → the season whose chunk has it. */
export interface CodecMemory { v: 1; blobs: Record<string, number>; programs: Record<string, number>; people: Record<string, [number, string]> }
export const newCodecMemory = (): CodecMemory => ({ v: 1, blobs: {}, programs: {}, people: {} });

/** A season's playbooks: each team's book entries, the program as a reference into `programs`. */
export type StoredBookEntry = Omit<BookEntry, 'program'> & { program: Ref };
export interface SeasonBooks {
  kind: 'season-books'; v: 1; season: number; teams: Record<string, StoredBookEntry[]>;
  /** The new system's books (../learning/state.ts), once the league has any; `inUse`: they were the ones called from that season. */
  fresh?: Record<string, StoredBookEntry[]>; inUse?: 'fresh';
}

export interface EncodedSnapshot {
  season: number;
  /** The `snapshot` chunk (evictable once thinned). */
  body: Uint8Array;
  /** The season's new chunks (never evicted). */
  books: SeasonBooks;
  programs: Record<string, PlayProgram>;
  blobs: Record<string, unknown>;
  people: Record<string, Record<string, unknown>>;
  /** What the store will hold once these are written (for the next season's snapshot). */
  memory: CodecMemory;
}

/** What a body needs loaded to decode: the seasons of each kind of chunk it points into. */
export interface SnapshotNeeds { season: number; weeks: number; books: number; programs: number[]; blobs: number[]; people: number[] }

/** The chunks a decode reads, loaded: by season. */
export interface SnapshotParts {
  books: SeasonBooks;
  programs: Record<number, Record<string, PlayProgram>>;
  blobs: Record<number, Record<string, unknown>>;
  people: Record<number, Record<string, Record<string, unknown>>>;
}

// --- tables ---------------------------------------------------------------------------------------------------------

type Seg = string | number;
/** A value's leaves in order: non-empty objects and arrays are walked, everything else is a leaf. */
function leaves(v: unknown, path: Seg[], out: [Seg[], unknown][]): void {
  if (v === undefined) return; // as JSON drops it
  if (Array.isArray(v) && v.length) { v.forEach((x, i) => leaves(x === undefined ? null : x, [...path, i], out)); return; }
  if (isObj(v) && Object.values(v).some((x) => x !== undefined)) { for (const [k, x] of Object.entries(v)) leaves(x, [...path, k], out); return; }
  out.push([path, isObj(v) ? {} : v]);
}
function setAt(root: Record<string, unknown>, path: readonly Seg[], v: unknown): void {
  let o: Record<string | number, unknown> = root;
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i]!, next = path[i + 1]!;
    o[k] ??= typeof next === 'number' ? [] : {};
    o = o[k] as Record<string | number, unknown>;
  }
  o[path[path.length - 1]!] = v;
}
const INT32 = 2 ** 31 - 1;
function scaleOf(vals: readonly unknown[], scales: readonly number[]): number {
  if (!vals.every((v) => typeof v === 'number' && Number.isFinite(v))) return 0;
  for (const s of scales) if ((vals as number[]).every((v) => Math.round(v * s) / s === v && Math.abs(Math.round(v * s)) <= INT32)) return s;
  return 0;
}

interface TableHead { keys: string[]; paths: Seg[][]; shapes: number[][]; cols: (number | null)[]; counts: number[]; json: unknown[][]; person: boolean }

/**
 * Rows as columns. `person`: the rows are players, whose `personFields` come from `people` (then `tags` holds, per
 * row, the season whose people chunk has him).
 */
function writeTable(w: ByteWriter, keys: string[], rows: readonly unknown[], cfg: SnapshotCodecConfig, person?: { fields: Set<string>; tags: number[] }): void {
  const pathIds = new Map<string, number>(), paths: Seg[][] = [], shapeIds = new Map<string, number>(), shapes: number[][] = [];
  const values: unknown[][] = [], rowShape: number[] = [];
  for (const row of rows) {
    const ls: [Seg[], unknown][] = [];
    leaves(row, [''], ls);
    const shape: number[] = [];
    for (const [p, v] of ls) {
      const k = JSON.stringify(p);
      let id = pathIds.get(k);
      if (id === undefined) { id = paths.push(p) - 1; pathIds.set(k, id); values.push([]); }
      shape.push(id);
      if (!(person && isPersonPath(p, person.fields))) values[id]!.push(v);
    }
    const sk = shape.join(',');
    let s = shapeIds.get(sk);
    if (s === undefined) { s = shapes.push(shape) - 1; shapeIds.set(sk, s); }
    rowShape.push(s);
  }
  const cols = values.map((v) => scaleOf(v, cfg.scales) || null);
  const head: TableHead = { keys, paths, shapes, cols, counts: values.map((v) => v.length), json: values.map((v, i) => (cols[i] ? [] : v)), person: !!person };
  writeJson(w, head);
  writeColumn(w, rowShape);
  if (person) writeColumn(w, person.tags);
  values.forEach((v, i) => { const s = cols[i]; if (s) writeColumn(w, (v as number[]).map((x) => Math.round(x * s))); });
}

function readTable(r: ByteReader, personOf?: (row: number, tag: number, key: string) => Record<string, unknown>, fields?: Set<string>): { keys: string[]; rows: unknown[] } {
  const head = readJson<TableHead>(r), n = head.keys.length;
  const rowShape = new Int32Array(n);
  readColumn(r, rowShape);
  const tags = new Int32Array(head.person ? n : 0);
  if (head.person) readColumn(r, tags);
  const vals: unknown[][] = head.cols.map((s, i) => {
    if (!s) return head.json[i]!;
    const a = new Int32Array(head.counts[i]!);
    readColumn(r, a);
    return Array.from(a, (x) => x / s);
  });
  const at = vals.map(() => 0);
  const rows = Array.from({ length: n }, (_, i) => {
    const o: Record<string, unknown> = {};
    const person = head.person && personOf ? personOf(i, tags[i]!, head.keys[i]!) : null;
    for (const id of head.shapes[rowShape[i]!]!) {
      const p = head.paths[id]!;
      if (person && fields && isPersonPath(p, fields)) { setAt(o, p, structuredClone(valueAt(person, p.slice(1)))); continue; }
      setAt(o, p, vals[id]![at[id]!++]);
    }
    return o[''];
  });
  return { keys: head.keys, rows };
}
/** A player's path (under the row's root '') into one of his person fields. */
const isPersonPath = (p: readonly Seg[], fields: Set<string>): boolean => typeof p[1] === 'string' && fields.has(p[1]);
function valueAt(v: unknown, p: readonly Seg[]): unknown {
  let o = v as Record<string | number, unknown>;
  for (const k of p) o = o?.[k] as Record<string | number, unknown>;
  return o;
}

// --- encode -----------------------------------------------------------------------------------------------------------

const MARK = { ref: '$ref', table: '$table', book: '$book', fresh: '$fresh', program: '$program' } as const;
const MARKS = new Set<string>(Object.values(MARK));

/** A season's snapshot as its body and new chunks, given what the store holds (`memory`; null: nothing yet). */
export function encodeSnapshot(snap: SeasonSnapshot, memory: CodecMemory | null, cfg: SnapshotCodecConfig = SNAPSHOT_CODEC): EncodedSnapshot {
  const season = snap.season, mem = memory ?? newCodecMemory();
  // What this season writes again: anything the memory places in this season or later (a season stored twice).
  const known = (m: Record<string, number>, k: string): number | null => { const s = m[k]; return s !== undefined && s < season ? s : null; };
  const next: CodecMemory = newCodecMemory();
  const programs: Record<string, PlayProgram> = {}, blobs: Record<string, unknown> = {}, people: Record<string, Record<string, unknown>> = {};
  const need = { programs: new Set<number>(), blobs: new Set<number>(), people: new Set<number>() };
  const programRef = (p: PlayProgram): Ref => {
    const h = hash64(JSON.stringify(p)), s = known(mem.programs, h) ?? (next.programs[h] ?? season);
    if (s === season) programs[h] = p;
    next.programs[h] = s;
    need.programs.add(s);
    return [s, h];
  };
  const w = snap.world, adapt = w.adapt, fresh = w.adaptNew;
  // Books: their own chunk. The new system's (../learning/state.ts) beside classic's, once the league has any.
  const booksIn = (a: AdaptState): SeasonBooks['teams'] => Object.fromEntries(Object.entries(a.staffs).map(([t, st]) => [t, st.book.map((e) => ({ ...e, program: programRef(e.program) }))]));
  const books: SeasonBooks = { kind: 'season-books', v: 1, season, teams: adapt ? booksIn(adapt) : {} };
  if (fresh) { books.fresh = booksIn(fresh); if (adaptInUse(w) === fresh) books.inUse = 'fresh'; }
  // Tables: the players, each staff's beliefs.
  const tables: { keys: string[]; rows: unknown[]; person?: { fields: Set<string>; tags: number[] } }[] = [];
  const table = (t: (typeof tables)[number]): Record<string, number> => ({ [MARK.table]: tables.push(t) - 1 });
  const fields = new Set(cfg.personFields), ids = Object.keys(w.franchise.players), tags: number[] = [];
  for (const id of ids) {
    const p = w.franchise.players[id] as unknown as Record<string, unknown>;
    const rec = Object.fromEntries(cfg.personFields.filter((f) => f in p).map((f) => [f, p[f]]));
    const h = hash64(JSON.stringify(rec)), had = mem.people[id];
    const s = had && had[1] === h && had[0] < season ? had[0] : season;
    if (s === season) people[id] = rec;
    next.people[id] = [s, h];
    need.people.add(s);
    tags.push(s);
  }
  const playersMark = table({ keys: ids, rows: ids.map((id) => w.franchise.players[id]), person: { fields, tags } });
  // Big parts by hash (after the marks above, so they're not stored twice).
  const intern = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    if (isObj(v)) { const ks = Object.keys(v); if (ks.length === 1 && MARKS.has(ks[0]!)) return v; }
    const inner = Array.isArray(v) ? v.map(intern) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, intern(x)]));
    const js = JSON.stringify(inner);
    if (js.length < cfg.minBytes) return inner;
    const h = hash64(js), s = known(mem.blobs, h) ?? (next.blobs[h] ?? season);
    if (s === season) blobs[h] = inner;
    next.blobs[h] = s;
    need.blobs.add(s);
    return { [MARK.ref]: [s, h] };
  };
  const packed = (a: AdaptState, mark: string): unknown => ({
    ...a,
    staffs: Object.fromEntries(Object.entries(a.staffs).map(([t, st]) => [t, { ...st, beliefs: table({ keys: Object.keys(st.beliefs), rows: Object.values(st.beliefs) }), book: { [mark]: t } }])),
    lore: Object.fromEntries(Object.entries(a.lore).map(([k, l]) => [k, { ...l, program: { [MARK.program]: programRef(l.program) } }])),
  });
  const rest = intern({ ...snap, world: { ...w, franchise: { ...w.franchise, players: playersMark }, adapt: adapt ? packed(adapt, MARK.book) : null, ...(fresh ? { adaptNew: packed(fresh, MARK.fresh) } : {}) } });
  const out = new ByteWriter();
  out.byte(cfg.format);
  const head: SnapshotNeeds = { season, weeks: snap.config.calendar.regularSeasonWeeks, books: season, programs: [...need.programs].sort((a, b) => a - b), blobs: [...need.blobs].sort((a, b) => a - b), people: [...need.people].sort((a, b) => a - b) };
  writeJson(out, head);
  writeJson(out, rest);
  out.uvarint(tables.length);
  for (const t of tables) writeTable(out, t.keys, t.rows, cfg, t.person);
  return { season, body: out.done(), books, programs, blobs, people, memory: next };
}

/** Whether stored bytes are a format-3 body. */
export const isEncodedSnapshot = (v: unknown): v is Uint8Array => v instanceof Uint8Array && v[0] === SNAPSHOT_CODEC.format;

/** What a body needs loaded (cheap: its header only). */
export function needsOf(body: Uint8Array): SnapshotNeeds {
  const r = new ByteReader(body);
  if (r.byte() !== SNAPSHOT_CODEC.format) throw new Error('not a stored snapshot');
  return readJson<SnapshotNeeds>(r);
}

/** The snapshot back, exactly, from its body and the chunks `needsOf` named. */
export function decodeSnapshot(body: Uint8Array, parts: SnapshotParts, cfg: SnapshotCodecConfig = SNAPSHOT_CODEC): SeasonSnapshot {
  const r = new ByteReader(body);
  if (r.byte() !== cfg.format) throw new Error('not a stored snapshot');
  readJson<SnapshotNeeds>(r);
  const rest = readJson<unknown>(r);
  const fields = new Set(cfg.personFields);
  const n = r.uvarint(), tables: { keys: string[]; rows: unknown[] }[] = [];
  for (let i = 0; i < n; i++) tables.push(readTable(r, (_row, tag, key) => {
    const p = parts.people[tag]?.[key];
    if (!p) throw new Error(`snapshot: player ${key} missing from the ${tag} people chunk`);
    return p;
  }, fields));
  const program = ([s, h]: Ref): PlayProgram => { const p = parts.programs[s]?.[h]; if (!p) throw new Error(`snapshot: program ${h} missing from ${s}`); return structuredClone(p); };
  const expand = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(expand);
    if (!isObj(v)) return v;
    const ks = Object.keys(v);
    if (ks.length === 1) {
      const k = ks[0]!, x = v[k];
      if (k === MARK.ref) { const [s, h] = x as Ref, b = parts.blobs[s]?.[h]; if (b === undefined) throw new Error(`snapshot: part ${h} missing from ${s}`); return expand(b); }
      if (k === MARK.table) { const t = tables[x as number]!; return Object.fromEntries(t.keys.map((key, i) => [key, t.rows[i]])); }
      if (k === MARK.book) return (parts.books.teams[x as string] ?? []).map((e) => ({ ...e, program: program(e.program) }));
      if (k === MARK.fresh) return (parts.books.fresh?.[x as string] ?? []).map((e) => ({ ...e, program: program(e.program) }));
      if (k === MARK.program) return program(x as Ref);
    }
    return Object.fromEntries(ks.map((k) => [k, expand(v[k])]));
  };
  return expand(rest) as SeasonSnapshot;
}

/** A season's playbooks from its `books` chunk and the programs it points at (every team's book, as its staff called from it). */
export function booksOf(books: SeasonBooks, programs: SnapshotParts['programs']): Record<string, BookEntry[]> {
  return Object.fromEntries(Object.entries((books.inUse && books.fresh) || books.teams).map(([t, es]) => [t, es.map((e) => {
    const p = programs[e.program[0]]?.[e.program[1]];
    if (!p) throw new Error(`books: program ${e.program[1]} missing from ${e.program[0]}`);
    return { ...e, program: structuredClone(p) } as BookEntry;
  })]));
}

/** The seasons of `programs` chunks a books chunk points into. */
export const bookSeasons = (books: SeasonBooks): number[] => [...new Set([...Object.values(books.teams), ...Object.values(books.fresh ?? {})].flatMap((es) => es.map((e) => e.program[0])))].sort((a, b) => a - b);
