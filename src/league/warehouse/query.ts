/**
 * Real-time questions across seasons: filter and group the season indexes' typed arrays and sum snaps, EPA, yards and
 * successes. Plain data in and out (indexes are typed arrays: transfer them to a worker once, then ask it anything).
 * When a question only touches one rollup cube (by family, call, team, body, play type or situation, by season), it
 * can be answered from the rollups instead (`answer` picks): the same numbers from a few kilobytes per season, with no
 * index loaded. Pure: no clock (time it from the host).
 */
import { DEFAULT_INDEX_CONFIG, type IndexConfig } from './config';
import { MOVE_KINDS } from '../../../engine/src/config/moves';
import { SERIES_OUTCOMES } from '../../../engine/src/series/series';
import { CUBES, moveKeyParts, type Cube, type Line, type SeasonRollup } from './rollup';
import { AFTER_NONE, findId, NO_GRADE, PLAY_TYPES, type Dictionary, type IndexColumn, type SeasonIndex } from './season_index';
import type { IntArray } from './bits';

/** `won`: the moves table only (1 = the move beat its man). `result`: worked out from the index (`resultsOf`). */
export type QueryColumn = IndexColumn | 'season' | 'won' | 'result';

/**
 * The `result` column's bits, worked out from the index's own columns (no rows needed): a touchdown (a scrimmage
 * snap's), a turnover (an interception or a lost fumble), a sack (a pass play with no carrier that lost yards: the
 * index's whole yards, so a sack of under half a yard reads as none), an explosive play (`IndexConfig.explosiveYards`).
 * Bits combine: a long gain that ends in a lost fumble is explosive and a turnover. Kicks: 0.
 *
 * "No carrier" is the `body` column's 0. The index has no other signal for it, and `body` is also 0 for a carrier the
 * log has no body for (`DimPlayer.body` is optional: logs that recorded no height). So a pass play whose carrier has no
 * recorded body and lost yards reads as a sack. Logs from this build record every carrier's body.
 */
export const RESULT_BITS = { td: 1, turnover: 2, sack: 4, explosive: 8 } as const;
export type ResultKind = keyof typeof RESULT_BITS;
/** Every `result` value with at least one of these bits (an `in` filter for "any of these results"). */
export const resultValues = (kinds: readonly ResultKind[]): number[] => {
  const m = kinds.reduce((a, k) => a | RESULT_BITS[k], 0);
  return Array.from({ length: 16 }, (_, v) => v).filter((v) => (v & m) !== 0);
};

const TD = SERIES_OUTCOMES.indexOf('touchdown'), INT = SERIES_OUTCOMES.indexOf('interception'), FUMBLE = SERIES_OUTCOMES.indexOf('fumbleLost');
const results = new WeakMap<IntArray, { run: number; pass: number; a: Uint8Array }>();
/** An index's `result` column (cached on the index for the config it was worked out with). */
export function resultsOf(x: SeasonIndex, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): Uint8Array {
  // Cached by the thresholds' values, copied: a config sent to a worker arrives as a copy, and one changed in place
  // after a read must not get the old column.
  const run = cfg.explosiveYards.run, pass = cfg.explosiveYards.pass, hit = results.get(x.cols.type);
  if (hit && hit.run === run && hit.pass === pass) return hit.a;
  const { type, down, outcome, yards, body } = x.cols, a = new Uint8Array(x.rows), ex = { run, pass };
  for (let i = 0; i < x.rows; i++) {
    const t = type[i]!;
    if (t === 3) continue;
    const o = outcome[i]!, y = yards[i]!, scrimmage = down[i]! > 0;
    let v = 0;
    if (scrimmage && o === TD) v |= RESULT_BITS.td;
    if (o === INT || o === FUMBLE) v |= RESULT_BITS.turnover;
    if (t === 2 && body[i] === 0 && y < 0 && o !== INT) v |= RESULT_BITS.sack;
    if ((t === 1 && y >= ex.run) || (t === 2 && y >= ex.pass)) v |= RESULT_BITS.explosive;
    a[i] = v;
  }
  results.set(x.cols.type, { run, pass, a });
  return a;
}

/** A play column of an index: stored, or worked out (`result`). */
const colOf = (x: SeasonIndex, c: QueryColumn, cfg: IndexConfig): IntArray => (c === 'result' ? resultsOf(x, cfg) : x.cols[c as IndexColumn]);

/** Keep rows whose column is one of `in`, and/or within `min`–`max`. */
export interface Filter { col: QueryColumn; in?: number[]; min?: number; max?: number }

export const MEASURES = ['snaps', 'share', 'epa', 'epaPerPlay', 'yards', 'yardsPerPlay', 'successes', 'successRate'] as const;
export type Measure = (typeof MEASURES)[number];

export interface Query {
  seasons?: { from: number; to: number };
  filters?: Filter[];
  groupBy?: QueryColumn[];
  /** Default: snaps, share, EPA per play, success rate. */
  measures?: Measure[];
  /** Count two-point tries too (down 0). Default false: scrimmage snaps, as the rollups count them. */
  includeTries?: boolean;
  /**
   * `plays` (default): a row per snap (`move` is its first carrier move, `moveWins` its tackles broken by a move).
   * `moves`: a row per carrier move aimed at a man; `move` and `body` are the move's kind and its carrier's body, `won`
   * whether it beat the man, every other column its play's. Measures then read: snaps = attempts, successes = wins
   * (broken tackles), successRate = win rate, yards = yards after the move, epa = its play's EPA.
   */
  table?: 'plays' | 'moves';
}

export interface QueryRow { key: number[]; values: number[] }
export interface QueryResult {
  groupBy: QueryColumn[];
  measures: Measure[];
  /** Sorted by key. */
  rows: QueryRow[];
  /** Rows looked at, and rows that matched (cube answers: snaps represented). */
  scanned: number;
  matched: number;
  via: 'scan' | `cube:${Cube | 'moves'}`;
}

const DEFAULT_MEASURES: Measure[] = ['snaps', 'share', 'epaPerPlay', 'successRate'];

/** Measures from a group's sums; share against `total` snaps. */
function measure(ms: readonly Measure[], l: Readonly<Line>, total: number): number[] {
  const [n, e, y, ok] = l;
  return ms.map((m) => {
    switch (m) {
      case 'snaps': return n;
      case 'share': return total ? n / total : 0;
      case 'epa': return e / 100;
      case 'epaPerPlay': return n ? e / 100 / n : 0;
      case 'yards': return y;
      case 'yardsPerPlay': return n ? y / n : 0;
      case 'successes': return ok;
      case 'successRate': return n ? ok / n : 0;
    }
  });
}

/** Groups (key → sums) into a result: share is within each season when grouped by season, else of everything matched. */
function finish(q: Query, groups: Map<string, { key: number[]; l: Line }>, scanned: number, via: QueryResult['via']): QueryResult {
  const groupBy = q.groupBy ?? [], ms = q.measures ?? DEFAULT_MEASURES, si = groupBy.indexOf('season');
  const totals = new Map<number, number>();
  let all = 0;
  for (const g of groups.values()) { all += g.l[0]; if (si >= 0) totals.set(g.key[si]!, (totals.get(g.key[si]!) ?? 0) + g.l[0]); }
  const rows = [...groups.values()].sort((a, b) => { for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return a.key[i]! - b.key[i]!; return 0; })
    .map((g) => ({ key: g.key, values: measure(ms, g.l, si >= 0 ? totals.get(g.key[si]!)! : all) }));
  return { groupBy, measures: ms, rows, scanned, matched: all, via };
}

const ranges = new WeakMap<IntArray, [number, number]>();
/** A column's min and max (cached on the array). */
function rangeOf(a: IntArray): [number, number] {
  let r = ranges.get(a);
  if (!r) { let lo = Infinity, hi = -Infinity; for (let i = 0; i < a.length; i++) { const v = a[i]!; if (v < lo) lo = v; if (v > hi) hi = v; } r = a.length ? [lo, hi] : [0, 0]; ranges.set(a, r); }
  return r;
}

const inSeasons = (q: Query, s: number): boolean => !q.seasons || (s >= q.seasons.from && s <= q.seasons.to);
const seasonOk = (q: Query, s: number): boolean => (q.filters ?? []).every((f) => f.col !== 'season' || ((!f.in || f.in.includes(s)) && (f.min === undefined || s >= f.min) && (f.max === undefined || s <= f.max)));

/** Answer a moves-table query by scanning the indexes' move rows. */
export function queryMoves(indexes: readonly SeasonIndex[], q: Query, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): QueryResult {
  const idxs = indexes.filter((x) => inSeasons(q, x.season) && seasonOk(q, x.season));
  const groupBy = q.groupBy ?? [];
  const filters = [...(q.filters ?? []).filter((f) => f.col !== 'season'), ...(q.includeTries ? [] : [{ col: 'down' as const, min: 1 }])];
  const groups = new Map<string, { key: number[]; l: Line }>();
  let scanned = 0;
  for (const x of idxs) {
    const mv = x.moves;
    if (!mv) continue;
    scanned += mv.rows;
    const m = mv.cols, at = (c: QueryColumn, j: number): number => {
      switch (c) {
        case 'season': return x.season;
        case 'move': return m.move[j]! + 1;
        case 'body': return m.body[j]!;
        case 'won': return m.won[j]!;
        default: return colOf(x, c, cfg)[m.row[j]!]!;
      }
    };
    rows: for (let j = 0; j < mv.rows; j++) {
      for (const f of filters) {
        const v = at(f.col, j);
        if ((f.in && !f.in.includes(v)) || (f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max)) continue rows;
      }
      const key = groupBy.map((c) => at(c, j)), id = key.join(',');
      const g = groups.get(id) ?? { key, l: [0, 0, 0, 0] as Line };
      const after = m.after[j]!;
      g.l[0]++; g.l[1] += x.cols.epa[m.row[j]!]!; g.l[2] += after === AFTER_NONE ? 0 : after; g.l[3] += m.won[j]!;
      groups.set(id, g);
    }
  }
  return finish(q, groups, scanned, 'scan');
}

/** Answer a query by scanning the indexes (`cfg`: what the derived `result` column reads). */
export function query(indexes: readonly SeasonIndex[], q: Query, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): QueryResult {
  if (q.table === 'moves') return queryMoves(indexes, q, cfg);
  const idxs = indexes.filter((x) => inSeasons(q, x.season) && seasonOk(q, x.season));
  const groupBy = q.groupBy ?? [];
  const filters = [...(q.filters ?? []).filter((f) => f.col !== 'season'), ...(q.includeTries ? [] : [{ col: 'down' as const, min: 1 }])];
  // Mixed-radix group keys: each grouped column's span over the indexes in play.
  const span = groupBy.map((c) => {
    if (c === 'season') { const ss = idxs.map((x) => x.season); return ss.length ? [Math.min(...ss), Math.max(...ss)] : [0, 0]; }
    let lo = Infinity, hi = -Infinity;
    for (const x of idxs) { const [a, b] = rangeOf(colOf(x, c, cfg)); if (x.rows) { lo = Math.min(lo, a); hi = Math.max(hi, b); } }
    return lo === Infinity ? [0, 0] : [lo, hi];
  });
  const stride: number[] = [];
  let size = 1;
  for (let g = groupBy.length - 1; g >= 0; g--) { stride[g] = size; size *= span[g]![1]! - span[g]![0]! + 1; }
  const dense = size <= 1 << 22;
  const accN = dense ? new Float64Array(size) : null, accE = dense ? new Float64Array(size) : null, accY = dense ? new Float64Array(size) : null, accK = dense ? new Float64Array(size) : null;
  const sparse = dense ? null : new Map<number, Line>();
  let scanned = 0;
  for (const x of idxs) {
    const n = x.rows;
    scanned += n;
    const fc: IntArray[] = [], lut: (Uint8Array | null)[] = [], lo: number[] = [], hi: number[] = [];
    for (const f of filters) {
      fc.push(colOf(x, f.col, cfg));
      if (f.in) { const m = new Uint8Array(Math.max(0, ...f.in.map((v) => v + 1))); for (const v of f.in) if (v >= 0) m[v] = 1; lut.push(m); } else lut.push(null);
      lo.push(f.min ?? -Infinity); hi.push(f.max ?? Infinity);
    }
    const nf = fc.length;
    let base = 0;
    const gc: IntArray[] = [], gs: number[] = [];
    groupBy.forEach((c, g) => {
      if (c === 'season') base += (x.season - span[g]![0]!) * stride[g]!;
      else { gc.push(colOf(x, c, cfg)); gs.push(stride[g]!); base -= span[g]![0]! * stride[g]!; }
    });
    const ng = gc.length, epa = x.cols.epa, yards = x.cols.yards, ok = x.cols.success;
    rows: for (let i = 0; i < n; i++) {
      for (let f = 0; f < nf; f++) {
        const v = fc[f]![i]!, m = lut[f];
        if (m ? v >= m.length || m[v] === 0 : false) continue rows;
        if (v < lo[f]! || v > hi[f]!) continue rows;
      }
      let k = base;
      for (let g = 0; g < ng; g++) k += gc[g]![i]! * gs[g]!;
      if (accN) { accN[k]!++; accE![k]! += epa[i]!; accY![k]! += yards[i]!; accK![k]! += ok[i]!; }
      else { const l = sparse!.get(k) ?? [0, 0, 0, 0]; l[0]++; l[1] += epa[i]!; l[2] += yards[i]!; l[3] += ok[i]!; sparse!.set(k, l); }
    }
  }
  const decode = (k: number): number[] => groupBy.map((_, g) => Math.floor(k / stride[g]!) % (span[g]![1]! - span[g]![0]! + 1) + span[g]![0]!);
  const groups = new Map<string, { key: number[]; l: Line }>();
  if (accN) { for (let k = 0; k < size; k++) if (accN[k]) groups.set(String(k), { key: decode(k), l: [accN[k]!, accE![k]!, accY![k]!, accK![k]!] }); }
  else for (const [k, l] of sparse!) groups.set(String(k), { key: decode(k), l });
  return finish(q, groups, scanned, 'scan');
}

// --- listing snaps (the Film Room) ------------------------------------------------------------------------------

/** How a listing ranks its snaps, best first: grade, points added (EPA), yards, or newest (season, then row). */
export const LIST_SORTS = ['grade', 'epa', 'yards', 'newest'] as const;
export type ListSort = (typeof LIST_SORTS)[number];

/**
 * A listing: the snaps that pass the filters, ranked by `sort`, the first `limit` of them. Kicks are never listed (no
 * snap to replay); two-point tries only with `includeTries`. Plain data, so a worker can answer it.
 */
export interface ListQuery {
  seasons?: { from: number; to: number };
  filters?: Filter[];
  includeTries?: boolean;
  sort: ListSort;
  limit: number;
  /**
   * Only the rows set to 1 here, per season: a filter the index can't hold (a player's snaps, from the season's rows).
   * With `masks`, a season that has none is skipped.
   */
  masks?: Record<number, Uint8Array>;
}

/** A listed snap: its season and row (a `PlayKey`), and the value it was ranked by (`newest`: its season). */
export interface ListHit { season: number; row: number; value: number }

export interface ListResult {
  sort: ListSort;
  /** Best first. */
  hits: ListHit[];
  /** Rows looked at, and rows that passed (before the limit). */
  scanned: number;
  matched: number;
  /** Seasons skipped because the listing needs grades (a grade sort or filter) and theirs were never worked out. */
  ungraded: number[];
}

/** A listing ranks by grade or filters on it: it needs the seasons' grades. */
export const needsGrades = (q: Pick<ListQuery, 'sort' | 'filters'>): boolean => q.sort === 'grade' || (q.filters ?? []).some((f) => f.col === 'grade');

/** `a` ranks ahead of `b`: a higher value, then the newer snap (season, then row). */
const ahead = (a: ListHit, b: ListHit): boolean => a.value !== b.value ? a.value > b.value : a.season !== b.season ? a.season > b.season : a.row > b.row;
export const compareHits = (a: ListHit, b: ListHit): number => (ahead(a, b) ? -1 : ahead(b, a) ? 1 : 0);

/** The best `limit` hits seen so far: a min-heap on rank (its root is the worst kept). */
class TopK {
  readonly h: ListHit[] = [];
  readonly k: number;
  constructor(limit: number) { this.k = limitOf(limit); }
  /** Would `x` be kept? (Checked before making the hit.) */
  wants(value: number, season: number, row: number): boolean {
    if (this.k <= 0) return false;
    if (this.h.length < this.k) return true;
    const w = this.h[0]!;
    return value !== w.value ? value > w.value : season !== w.season ? season > w.season : row > w.row;
  }
  push(x: ListHit): void {
    const h = this.h;
    if (h.length < this.k) {
      h.push(x);
      for (let i = h.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!ahead(h[p]!, h[i]!)) break; [h[p], h[i]] = [h[i]!, h[p]!]; i = p; }
      return;
    }
    h[0] = x;
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < h.length && ahead(h[m]!, h[l]!)) m = l;
      if (r < h.length && ahead(h[m]!, h[r]!)) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i]!, h[m]!]; i = m;
    }
  }
  sorted(): ListHit[] { return [...this.h].sort(compareHits); }
}

/**
 * A listing's limit as a count: whole, at least 0. Infinity: no limit here (the Film Room caps it at its `maxLimit`);
 * NaN and -Infinity: 0, nothing listed.
 */
export const limitOf = (limit: number): number => (limit === Infinity ? Infinity : Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0);

/**
 * List snaps by scanning the indexes: one pass, a bounded top-K (memory: `limit` hits, whatever the seasons). A limit of
 * 0 or less, or NaN, still scans and counts (`matched`) but lists no hits. `cfg`: what `result` reads.
 */
export function listRows(indexes: readonly SeasonIndex[], q: ListQuery, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): ListResult {
  const top = new TopK(q.limit);
  const grades = needsGrades(q), ungraded: number[] = [];
  const filters = [...(q.filters ?? []).filter((f) => f.col !== 'season'), ...(q.includeTries ? [] : [{ col: 'down' as const, min: 1 }])];
  let scanned = 0, matched = 0;
  const qs = { seasons: q.seasons, filters: q.filters } as Query;
  for (const x of indexes) {
    if (!inSeasons(qs, x.season) || !seasonOk(qs, x.season)) continue;
    const mask = q.masks ? q.masks[x.season] : undefined;
    if (q.masks && !mask) continue;
    if (grades && !x.graded) { ungraded.push(x.season); continue; }
    const n = x.rows;
    scanned += n;
    const fc: IntArray[] = [], lut: (Uint8Array | null)[] = [], lo: number[] = [], hi: number[] = [];
    for (const f of filters) {
      fc.push(colOf(x, f.col, cfg));
      if (f.in) { const m = new Uint8Array(Math.max(0, ...f.in.map((v) => v + 1))); for (const v of f.in) if (v >= 0) m[v] = 1; lut.push(m); } else lut.push(null);
      lo.push(f.min ?? -Infinity); hi.push(f.max ?? Infinity);
    }
    const nf = fc.length, type = x.cols.type, grade = x.cols.grade, s = x.season;
    const val: IntArray | null = q.sort === 'grade' ? grade : q.sort === 'epa' ? x.cols.epa : q.sort === 'yards' ? x.cols.yards : null;
    rows: for (let i = 0; i < n; i++) {
      if (type[i] === 3 || (mask && !mask[i]) || (grades && grade[i] === NO_GRADE)) continue;
      for (let f = 0; f < nf; f++) {
        const v = fc[f]![i]!, m = lut[f];
        if (m ? v >= m.length || m[v] === 0 : false) continue rows;
        if (v < lo[f]! || v > hi[f]!) continue rows;
      }
      matched++;
      const v = val ? val[i]! : s;
      if (top.wants(v, s, i)) top.push({ season: s, row: i, value: v });
    }
  }
  return { sort: q.sort, hits: top.sorted(), scanned, matched, ungraded };
}

/** Two listings of the same sort as one (seasons scanned apart, or disjoint filters over the same seasons): the best `limit`. */
export function mergeLists(a: ListResult, b: ListResult, limit: number): ListResult {
  const seen = new Set<string>(), hits: ListHit[] = [];
  for (const h of [...a.hits, ...b.hits].sort(compareHits)) { const k = `${h.season}:${h.row}`; if (!seen.has(k)) { seen.add(k); hits.push(h); } }
  return { sort: a.sort, hits: hits.slice(0, limitOf(limit)), scanned: a.scanned + b.scanned, matched: a.matched + b.matched, ungraded: [...new Set([...a.ungraded, ...b.ungraded])].sort((x, y) => x - y) };
}

/** The index columns each cube's keys stand for. */
const CUBE_COLS: Record<Cube, QueryColumn[]> = { family: ['family'], call: ['call'], off: ['off'], def: ['def'], body: ['body'], type: ['type'], situation: ['down', 'dist', 'zone'] };

/** The moves cube's columns (`SeasonRollup.moves` keys). */
const MOVE_CUBE_COLS: QueryColumn[] = ['move', 'off', 'def', 'body'];

/** The cube that can answer a query (every filtered and grouped column in it, besides the season), or null. */
export function cubeFor(q: Query): Cube | 'moves' | null {
  if (q.includeTries) return null;
  const used = [...(q.groupBy ?? []), ...(q.filters ?? []).map((f) => f.col)].filter((c) => c !== 'season');
  if (q.table === 'moves') return used.every((u) => MOVE_CUBE_COLS.includes(u)) ? 'moves' : null;
  for (const c of CUBES) if (used.every((u) => CUBE_COLS[c].includes(u))) return c;
  return null;
}

/** A moves cube key as index values: [move + 1, offense, defense, body] (null: a name this dictionary doesn't know). */
function moveKeyValues(k: string, dict: Dictionary, cfg: IndexConfig): number[] | null {
  const p = moveKeyParts(k), mv = (MOVE_KINDS as readonly string[]).indexOf(p.move), o = findId(dict, 'teams', p.off), d = findId(dict, 'teams', p.def);
  if (mv < 0 || o < 0 || d < 0) return null;
  return [mv + 1, o, d, p.body === 'none' ? 0 : Math.floor(Number(p.body) / cfg.weightBinLb) + 1];
}

/** A cube key as index values (null: a name this dictionary doesn't know). */
function keyValues(cube: Cube, k: string, dict: Dictionary, cfg: IndexConfig): number[] | null {
  switch (cube) {
    case 'family': { const i = findId(dict, 'families', k); return i < 0 ? null : [i]; }
    case 'call': { const i = findId(dict, 'calls', k); return i < 0 ? null : [i]; }
    case 'off': case 'def': { const i = findId(dict, 'teams', k); return i < 0 ? null : [i]; }
    case 'body': return [k === 'none' ? 0 : Math.floor(Number(k) / cfg.weightBinLb) + 1];
    case 'type': return [Math.max(0, (PLAY_TYPES as readonly string[]).indexOf(k))];
    case 'situation': return k.split('|').map(Number);
  }
}

/** Answer a query from the rollups (it must fit one cube: `cubeFor`). */
export function queryRollups(rollups: readonly SeasonRollup[], dict: Dictionary, q: Query, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): QueryResult {
  const cube = cubeFor(q);
  if (!cube) throw new Error('warehouse: this query needs the indexes (no single cube holds it)');
  const cols = cube === 'moves' ? MOVE_CUBE_COLS : CUBE_COLS[cube], groupBy = q.groupBy ?? [];
  const pass = (col: QueryColumn, v: number): boolean => (q.filters ?? []).every((f) => f.col !== col || ((!f.in || f.in.includes(v)) && (f.min === undefined || v >= f.min) && (f.max === undefined || v <= f.max)));
  const groups = new Map<string, { key: number[]; l: Line }>(), memo = new Map<string, number[] | null>();
  let scanned = 0;
  for (const r of rollups) {
    if (!inSeasons(q, r.season) || !pass('season', r.season)) continue;
    const lines = cube === 'moves' ? r.moves ?? {} : r.cubes[cube];
    for (const l of Object.values(lines)) if (cube === 'moves') scanned += l[0];
    if (cube !== 'moves') scanned += r.total[0];
    for (const [k, l] of Object.entries(lines)) {
      let vals = memo.get(k);
      if (vals === undefined) { vals = cube === 'moves' ? moveKeyValues(k, dict, cfg) : keyValues(cube, k, dict, cfg); memo.set(k, vals); }
      if (!vals || !cols.every((c, i) => pass(c, vals[i]!))) continue;
      const key = groupBy.map((c) => (c === 'season' ? r.season : vals[cols.indexOf(c)]!));
      const id = key.join(',');
      const g = groups.get(id) ?? { key, l: [0, 0, 0, 0] as Line };
      g.l[0] += l[0]; g.l[1] += l[1]; g.l[2] += l[2]; g.l[3] += l[3];
      groups.set(id, g);
    }
  }
  return finish(q, groups, scanned, `cube:${cube}`);
}

/** Answer from the rollups when a cube holds the question, else scan the indexes. */
export function answer(q: Query, from: { indexes?: readonly SeasonIndex[]; rollups?: readonly SeasonRollup[]; dict?: Dictionary; cfg?: IndexConfig }): QueryResult {
  if (from.rollups && from.dict && cubeFor(q)) return queryRollups(from.rollups, from.dict, q, from.cfg);
  if (!from.indexes) throw new Error('warehouse: this query needs the indexes');
  return query(from.indexes, q, from.cfg);
}
