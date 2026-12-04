/**
 * The season index: a narrow table of every play of a season, one row per `fact_play` row (in the same order, so
 * index row i points at the season's full row i), with only the small integer columns that questions filter and group
 * on. Columns are typed arrays (fast scans in a worker, transferable buffers); dictionary columns (teams, families,
 * programs, calls) hold ids into a `Dictionary` that is stable across every season loaded. Packed, each column is
 * bit-packed (`bits.ts`) and the season carries its own small dictionaries by name, so one chunk is self-contained:
 * `unpackSeasonIndex` maps its names onto the host's ids. Pure.
 */
import { COL, KICK_KIND, PLAY_KINDS, outcomeOf, type DimProgram, type Warehouse } from '../playlog';
import { succeeded } from '../match';
import { ByteReader, ByteWriter, readColumn, readJson, writeColumn, writeJson, type IntArray } from './bits';
import { DEFAULT_INDEX_CONFIG, type IndexConfig } from './config';

/** Names ↔ ids, stable across seasons (append-only). */
export interface Dictionary { teams: string[]; families: string[]; programs: string[]; calls: string[] }
export type DictKind = keyof Dictionary;
export const DICT_KINDS: readonly DictKind[] = ['teams', 'families', 'programs', 'calls'];
export const emptyDictionary = (): Dictionary => ({ teams: [], families: [], programs: [], calls: [] });

const lookups = new WeakMap<string[], Map<string, number>>();
function lookup(list: string[]): Map<string, number> {
  let m = lookups.get(list);
  if (!m || m.size !== list.length) { m = new Map(list.map((n, i) => [n, i])); lookups.set(list, m); }
  return m;
}
/** The id of a name, added if new. */
export function idOf(d: Dictionary, kind: DictKind, name: string): number {
  const list = d[kind], m = lookup(list);
  let i = m.get(name);
  if (i === undefined) { i = list.push(name) - 1; m.set(name, i); }
  return i;
}
/** The id of a name, or -1. */
export const findId = (d: Dictionary, kind: DictKind, name: string): number => lookup(d[kind]).get(name) ?? -1;

/** A program as the index names it: `e:<engine play>` or `p:<program id>`. */
export const programName = (p: DimProgram): string => (p.kind === 'engine' ? `e:${p.id}` : `p:${p.program.id}`);

/** What kind of play: 0 other, 1 run, 2 pass, 3 a kick (kickoff, punt, field goal, extra point). */
export const PLAY_TYPES = ['other', 'run', 'pass', 'kick'] as const;

/** The columns, in packed order; `dict` columns hold Dictionary ids. */
export const INDEX_COLUMNS = [
  /** The game's week + 1 (0 = not known). */
  { id: 'week', array: Uint8Array },
  /** The game: its key in the season's warehouse (`games`). */
  { id: 'game', array: Uint16Array },
  { id: 'off', array: Uint16Array, dict: 'teams' },
  { id: 'def', array: Uint16Array, dict: 'teams' },
  { id: 'family', array: Uint16Array, dict: 'families' },
  { id: 'program', array: Uint32Array, dict: 'programs' },
  { id: 'call', array: Uint16Array, dict: 'calls' },
  /** 1–4; 0 = a two-point (or XFL) try. */
  { id: 'down', array: Uint8Array },
  /** Distance bucket (`IndexConfig.distanceEdges`). */
  { id: 'dist', array: Uint8Array },
  /** Field zone (`IndexConfig.zoneEdges`). */
  { id: 'zone', array: Uint8Array },
  /** The play log's outcome code (`SERIES_OUTCOMES`; a try: 2 good, 0 not). */
  { id: 'outcome', array: Uint8Array },
  /** Whole yards gained. */
  { id: 'yards', array: Int8Array },
  /** EPA, hundredths of a point. */
  { id: 'epa', array: Int16Array },
  /** The first ball carrier's weight bin + 1 (`IndexConfig.weightBinLb`); 0 = no carrier. */
  { id: 'body', array: Uint8Array },
  /** 1 = a successful snap. */
  { id: 'success', array: Uint8Array },
  /** `PLAY_TYPES` code. */
  { id: 'type', array: Uint8Array },
] as const satisfies readonly { id: string; array: new (n: number) => IntArray; dict?: DictKind }[];

export type IndexColumn = (typeof INDEX_COLUMNS)[number]['id'];
export type IndexColumns = { [K in (typeof INDEX_COLUMNS)[number] as K['id']]: InstanceType<K['array']> };

export interface SeasonIndex {
  season: number;
  rows: number;
  cols: IndexColumns;
}

const bucket = (v: number, edges: readonly number[]): number => { let b = 0; for (const e of edges) if (v >= e) b++; return b; };
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function emptyColumns(rows: number): IndexColumns {
  return Object.fromEntries(INDEX_COLUMNS.map((c) => [c.id, new c.array(rows)])) as unknown as IndexColumns;
}

/** Run or pass, from a family name (or the engine's playbook for `engine:<id>`). */
export function playTypeOf(family: string, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): number {
  if (family.startsWith('run:')) return 1;
  if (family.startsWith('pass:')) return 2;
  if (family.startsWith('engine:')) { const e = cfg.enginePlays.find((p) => p.id === family.slice(7)); return e ? (e.type === 'run' ? 1 : 2) : 0; }
  return 0;
}

/** A season's index from its play log (one warehouse: `mergeWarehouses` of the season's games). */
export function buildSeasonIndex(wh: Warehouse, dict: Dictionary, o: { season?: number; cfg?: IndexConfig } = {}): SeasonIndex {
  const cfg = o.cfg ?? DEFAULT_INDEX_CONFIG;
  const n = wh.plays.length, cols = emptyColumns(n);
  const season = o.season ?? wh.games[0]?.season ?? 0;
  const famType = wh.families.map((f) => playTypeOf(f, cfg));
  const famId = wh.families.map((f) => idOf(dict, 'families', f));
  const progId = wh.programs.map((p) => idOf(dict, 'programs', programName(p)));
  const callId = wh.calls.map((c) => idOf(dict, 'calls', c));
  const teams = wh.games.map((g) => [idOf(dict, 'teams', g.home), idOf(dict, 'teams', g.away)] as const);
  for (let i = 0; i < n; i++) {
    const r = wh.plays[i]!, g = r[COL.game]!, gm = wh.games[g]!, side = r[COL.offense]!, kind = r[COL.kind]!, tryRow = kind === 1, kick = kind >= KICK_KIND;
    // Down 0: not a scrimmage down (a try, or a kick: its family is `kick:<kind>`, type 3), left out of scrimmage counts.
    const down = tryRow || kick ? 0 : r[COL.down]!, yards = r[COL.yards]! / 100, outcome = r[COL.outcome]!;
    cols.week[i] = gm.week === undefined ? 0 : clamp(gm.week + 1, 0, 255);
    cols.game[i] = g;
    cols.off[i] = teams[g]![side === 0 ? 0 : 1];
    cols.def[i] = teams[g]![side === 0 ? 1 : 0];
    cols.family[i] = kick ? idOf(dict, 'families', `kick:${PLAY_KINDS[kind]}`) : famId[r[COL.family]!]!;
    cols.program[i] = kick ? idOf(dict, 'programs', `k:${PLAY_KINDS[kind]}`) : progId[r[COL.program]!]!;
    cols.call[i] = kick ? idOf(dict, 'calls', 'kick') : callId[r[COL.call]!]!;
    cols.down[i] = down;
    cols.dist[i] = bucket(r[COL.distance]!, cfg.distanceEdges);
    cols.zone[i] = bucket(r[COL.yardsToGoal]!, cfg.zoneEdges);
    cols.outcome[i] = outcome;
    cols.yards[i] = clamp(Math.round(yards), -128, 127);
    cols.epa[i] = clamp(r[COL.epa]!, -32768, 32767);
    const c = r[COL.carrier]!, k = c >= 0 && c < 11 ? wh.units[r[COL.unitO]!]?.[c] ?? -1 : -1, body = k >= 0 ? wh.players[k]?.body : undefined;
    cols.body[i] = body ? clamp(Math.floor(body.weightLb / cfg.weightBinLb) + 1, 1, 255) : 0;
    cols.success[i] = kick ? 0 : tryRow ? (outcome === 2 ? 1 : 0) : succeeded(down, r[COL.distance]!, yards, outcomeOf(outcome), cfg.success) ? 1 : 0;
    cols.type[i] = kick ? 3 : famType[r[COL.family]!]!;
  }
  return { season, rows: n, cols };
}

/** The body column's value back as the bin's weight in pounds (null: no carrier). */
export const binLb = (v: number, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): number | null => (v ? (v - 1) * cfg.weightBinLb : null);

const INDEX_FORMAT = 1;

/** One season's index as bytes (the storage's `index` chunk). `sizes`, if given, gets the bytes of its two parts. */
export function packSeasonIndex(idx: SeasonIndex, dict: Dictionary, sizes?: { names: number; columns: number }): Uint8Array {
  const w = new ByteWriter();
  w.byte(INDEX_FORMAT);
  w.uvarint(idx.season);
  w.uvarint(idx.rows);
  // Local dictionaries: the names this season uses, in first-use order.
  const local: Record<DictKind, string[]> = { teams: [], families: [], programs: [], calls: [] };
  const remap: Partial<Record<IndexColumn, Uint32Array>> = {};
  for (const c of INDEX_COLUMNS) {
    if (!('dict' in c)) continue;
    const col = idx.cols[c.id], seen = new Map<number, number>(), out = new Uint32Array(idx.rows), names = local[c.dict];
    const known = new Map(names.map((nm, i) => [nm, i]));
    for (let i = 0; i < idx.rows; i++) {
      const g = col[i]!;
      let l = seen.get(g);
      if (l === undefined) {
        const nm = dict[c.dict][g]!;
        l = known.get(nm);
        if (l === undefined) { l = names.push(nm) - 1; known.set(nm, l); }
        seen.set(g, l);
      }
      out[i] = l;
    }
    remap[c.id] = out;
  }
  writeJson(w, local);
  const at = w.length;
  for (const c of INDEX_COLUMNS) writeColumn(w, remap[c.id] ?? idx.cols[c.id]);
  if (sizes) { sizes.names = at; sizes.columns = w.length - at; }
  return w.done();
}

/** A packed season index, its names added to `dict` and its columns in `dict`'s ids. */
export function unpackSeasonIndex(bytes: Uint8Array, dict: Dictionary): SeasonIndex {
  const r = new ByteReader(bytes);
  const v = r.byte();
  if (v !== INDEX_FORMAT) throw new Error(`warehouse: index format ${v} unknown`);
  const season = r.uvarint(), rows = r.uvarint();
  const local = readJson<Record<DictKind, string[]>>(r);
  const cols = emptyColumns(rows);
  for (const c of INDEX_COLUMNS) {
    readColumn(r, cols[c.id]);
    if ('dict' in c) {
      const ids = local[c.dict].map((nm) => idOf(dict, c.dict, nm)), col = cols[c.id];
      for (let i = 0; i < rows; i++) col[i] = ids[col[i]!]!;
    }
  }
  return { season, rows, cols };
}

/** The buffers of some indexes, to transfer them to or from a worker. */
export const transferablesOf = (idxs: readonly SeasonIndex[]): ArrayBuffer[] => idxs.flatMap((x) => INDEX_COLUMNS.map((c) => x.cols[c.id].buffer as ArrayBuffer));
