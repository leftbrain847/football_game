/**
 * The Film Room's query (#241 item 3b, docs/decisions/film_room.md): find any snap the league has played, filtered and
 * ranked, and say which seasons can't answer until they're rebuilt. It reads the season indexes (kept forever), and a
 * season's rows only for a player filter (the index has no players). The ranking is the warehouse's listing
 * (`listRows`: one scan, a bounded top-K), run a few seasons at a time through `scan` (a worker's, or on the page),
 * merged as it goes, with progress and cancel between chunks. Pure but for the source's reads (async).
 */
import { COL, MCOL, type Warehouse } from '../playlog';
import {
  DEFAULT_INDEX_CONFIG, findId, limitOf, listRows, mergeLists, NO_GRADE, resultValues,
  type Dictionary, type Filter, type IndexConfig, type ListHit, type ListQuery, type ListResult, type ListSort, type ResultKind, type SeasonIndex, type SeasonRollup,
} from '../warehouse';
import { involvedOf } from '../warehouse/grade';
import { addressOf, type SnapAddress } from './address';
import { areaMask, DEFAULT_ALIGNMENT_CONFIG, type AlignmentConfig } from './alignment';
import { programIndexName, ruleEraSeasons } from './lineage';
import { DEFAULT_PACKAGE_CONFIG, packageMask, type PackageConfig } from './packages';

export interface FilmRoomConfig {
  /** Snaps a listing returns unless asked (`limitOf`: Infinity means up to `maxLimit`, NaN lists none). */
  limit: number;
  /** The most a listing returns. */
  maxLimit: number;
  /** With no seasons, game or rule era asked: the latest this many seasons (a decade). */
  defaultSeasons: number;
  /** Seasons read and scanned per step (progress and cancel between steps). */
  chunk: number;
}

export const DEFAULT_FILM_ROOM_CONFIG: FilmRoomConfig = { limit: 50, maxLimit: 500, defaultSeasons: 10, chunk: 4 };

/** What the Film Room reads: an `InsightSource` has all of it. */
export interface FilmSource {
  /** The league's world key: every address carries it. */
  id: string;
  /** Seasons with an index, ascending. */
  seasons(): number[];
  /** Every season's rollup (the rules each season was played under). */
  rollups(): readonly Pick<SeasonRollup, 'season' | 'rules'>[];
  dictionary(): Dictionary;
  index(season: number): Promise<SeasonIndex | null>;
  /** A season's full rows (null: evicted, or never stored). Absent: the host keeps none. */
  rows?(season: number): Promise<Warehouse | null>;
}

export interface FilmQuery {
  /** Seasons, inclusive. Default: the latest `defaultSeasons` (or the game's season, or the rule era). */
  seasons?: { from: number; to: number };
  /** Weeks as the log has them (`SnapAddress.week`). */
  weeks?: number[];
  /** One game: its season and its key in that season's log. */
  game?: { season: number; game: number };
  /** A team on offense, on defense, or either. */
  team?: { team: string; side: 'off' | 'def' | 'either' };
  /**
   * A player: `field` (default) any snap he was one of the 22 on; `action` only snaps about him (the carrier, the
   * target, a tackler, a defender who covered, forced, pressured or missed, a man in a move: the grade's `involvedOf`).
   * Needs the seasons' rows.
   */
  player?: { id: string; how?: 'field' | 'action' };
  /** Snaps whose lineup (formation at tick 0, measured from the ball) has this area (`AlignmentConfig.areas` id). Needs the seasons' rows. An id the config doesn't have matches nothing. */
  area?: string;
  /** Snaps where either side lined up in this package (`PackageRecord.id`, `packageIdOf`): a look, mirrors and a yard of give included. Needs the seasons' rows. An id nobody ran matches nothing. */
  package?: string;
  downs?: number[];
  /** Distance buckets (`IndexConfig.distanceEdges`) and field zones (`IndexConfig.zoneEdges`). */
  distances?: number[];
  zones?: number[];
  /** Play families and defensive calls, by name. */
  families?: string[];
  calls?: string[];
  /** Any of these results (the warehouse's `result` column). */
  results?: ResultKind[];
  /** The seasons just before a rule change or from it, until the next (`ruleEraSeasons`). */
  ruleEra?: { change: number; side: 'before' | 'after' };
  /** A grade at least this (0–100). Seasons never graded can't answer: they're listed to rebuild. */
  minGrade?: number;
  /** Programs by id: a play's lineage (`lineageOf`), or any set of plays. */
  programs?: string[];
  /** Two-point tries too (default true: they are snaps); `false` leaves them out, scrimmage snaps only. */
  tries?: boolean;
  sort: ListSort;
  limit?: number;
}

export interface FilmHit {
  address: SnapAddress;
  /** The value it was ranked by (`newest`: its season). */
  value: number;
  /** 0–100, or null: not graded. */
  grade: number | null;
  /** Points added, and whole yards. */
  epa: number;
  yards: number;
  off: string;
  def: string;
  family: string;
}

/**
 * A season that can't answer this query until it's rebuilt (re-simmed): its rows are gone (a player filter), it was
 * never graded (a grade sort or minimum), or its index didn't come back (missing or unreadable).
 */
export interface Rebuild { season: number; why: 'rows' | 'grade' | 'index' }

export interface FilmResult {
  hits: FilmHit[];
  /** The seasons asked (after the defaults, a game and the rule era: null when none), and those whose index was read. */
  range: { from: number; to: number } | null;
  seasons: number[];
  scanned: number;
  matched: number;
  rebuild: Rebuild[];
  /** Stopped early (`signal.aborted`): the hits are the best of the seasons read so far. */
  cancelled: boolean;
}

/** Runs a listing over some indexes: the scan worker's, or `listRows` on the page. */
export type ListScan = (indexes: readonly SeasonIndex[], q: ListQuery, cfg: IndexConfig) => ListResult | Promise<ListResult>;

export interface FindOptions {
  scan?: ListScan;
  onProgress?: (share: number) => void;
  /** Checked between chunks. */
  signal?: { readonly aborted: boolean };
  cfg?: FilmRoomConfig;
  /** The index settings the `result` filter reads (explosive yards). */
  index?: IndexConfig;
  /** The areas an `area` filter names. */
  alignment?: AlignmentConfig;
  /** The grid and words a `package` filter reads. */
  packages?: PackageConfig;
}

/** A player's snaps in a season's rows (1 = his), as a listing's mask. */
export function playerMask(wh: Warehouse, player: string, how: 'field' | 'action' = 'field'): Uint8Array {
  const out = new Uint8Array(wh.plays.length), ks = new Set<number>();
  wh.players.forEach((p, k) => { if (p.id === player) ks.add(k); });
  if (!ks.size) return out;
  if (how === 'field') {
    // A player can have more than one `players` row (one per version of him the log saw).
    const units = wh.units.map((u) => u.some((k) => ks.has(k)));
    wh.plays.forEach((r, i) => { if (units[r[COL.unitO]!] || units[r[COL.unitD]!]) out[i] = 1; });
    return out;
  }
  const movesBy = new Map<number, number[][]>();
  for (const m of wh.moves ?? []) { const p = m[MCOL.play]!; (movesBy.get(p) ?? movesBy.set(p, []).get(p)!).push(m); }
  wh.plays.forEach((_, i) => { if (involvedOf(wh, i, movesBy.get(i) ?? []).includes(player)) out[i] = 1; });
  return out;
}

/** The seasons a query reads: its seasons, a game's, a rule era's (intersected), else the latest `defaultSeasons`. */
export function seasonsFor(src: Pick<FilmSource, 'seasons' | 'rollups'>, q: FilmQuery, cfg: FilmRoomConfig = DEFAULT_FILM_ROOM_CONFIG): { range: { from: number; to: number } | null; seasons: number[] } {
  const all = src.seasons();
  let from = -Infinity, to = Infinity, asked = false;
  const cut = (r: { from: number; to: number }): void => { from = Math.max(from, r.from); to = Math.min(to, r.to); asked = true; };
  if (q.seasons) cut(q.seasons);
  if (q.game) cut({ from: q.game.season, to: q.game.season });
  if (q.ruleEra) {
    const e = ruleEraSeasons(src.rollups(), q.ruleEra.change, q.ruleEra.side);
    if (!e) return { range: null, seasons: [] };
    cut(e);
  }
  if (!asked) {
    const last = all.slice(-Math.max(1, cfg.defaultSeasons));
    if (!last.length) return { range: null, seasons: [] };
    from = last[0]!; to = last[last.length - 1]!;
  }
  if (from > to) return { range: null, seasons: [] };
  return { range: { from, to }, seasons: all.filter((s) => s >= from && s <= to) };
}

/** The listing's filters for a query, in the dictionary's ids (a name it doesn't know matches nothing). */
export function filtersFor(q: FilmQuery, dict: Dictionary): Filter[] {
  const ids = (kind: 'families' | 'calls' | 'programs' | 'teams', names: readonly string[]): number[] => names.map((n) => findId(dict, kind, n)).filter((i) => i >= 0);
  const f: Filter[] = [];
  if (q.weeks) f.push({ col: 'week', in: q.weeks.map((w) => w + 1) });
  if (q.game) f.push({ col: 'game', in: [q.game.game] });
  if (q.team && q.team.side !== 'either') f.push({ col: q.team.side, in: ids('teams', [q.team.team]) });
  if (q.downs) f.push({ col: 'down', in: [...q.downs] });
  if (q.distances) f.push({ col: 'dist', in: [...q.distances] });
  if (q.zones) f.push({ col: 'zone', in: [...q.zones] });
  if (q.families) f.push({ col: 'family', in: ids('families', q.families) });
  if (q.calls) f.push({ col: 'call', in: ids('calls', q.calls) });
  if (q.results) f.push({ col: 'result', in: resultValues(q.results) });
  if (q.minGrade !== undefined) f.push({ col: 'grade', min: q.minGrade, max: 100 });
  if (q.programs) f.push({ col: 'program', in: ids('programs', q.programs.map(programIndexName)) });
  return f;
}

/** A listed snap as the Film Room shows it, from its season's index (and rows, when read). */
function hitOf(world: string, x: SeasonIndex, h: ListHit, dict: Dictionary, wh: Warehouse | undefined): FilmHit {
  const g = x.cols.grade[h.row]!;
  return {
    address: addressOf(world, x, h.row, dict, wh), value: h.value, grade: g === NO_GRADE ? null : g,
    epa: x.cols.epa[h.row]! / 100, yards: x.cols.yards[h.row]!,
    off: dict.teams[x.cols.off[h.row]!]!, def: dict.teams[x.cols.def[h.row]!]!, family: dict.families[x.cols.family[h.row]!]!,
  };
}

/** Find snaps: the best `limit` by `sort` over the query's seasons, and the seasons to rebuild for a full answer. */
export async function findSnaps(src: FilmSource, q: FilmQuery, o: FindOptions = {}): Promise<FilmResult> {
  const cfg = o.cfg ?? DEFAULT_FILM_ROOM_CONFIG, scan: ListScan = o.scan ?? listRows;
  const limit = Math.min(cfg.maxLimit, limitOf(q.limit ?? cfg.limit)), icfg = o.index ?? DEFAULT_INDEX_CONFIG;
  const dict = src.dictionary(), { range, seasons } = seasonsFor(src, q, cfg);
  const filters = filtersFor(q, dict), base: ListQuery = { filters, sort: q.sort, limit, ...(q.tries === false ? {} : { includeTries: true }) };
  // Either side: two disjoint listings (a team is never on both sides of a snap), merged.
  const sides: Filter[][] = q.team?.side === 'either' ? (['off', 'def'] as const).map((c) => [{ col: c, in: [findId(dict, 'teams', q.team!.team)].filter((i) => i >= 0) }]) : [[]];
  let acc: ListResult = { sort: q.sort, hits: [], scanned: 0, matched: 0, ungraded: [] };
  const rebuild: Rebuild[] = [], looked: number[] = [];
  // Hits are made as they enter the top K, from the chunk's index (and rows): nothing of a chunk is kept after it.
  let made = new Map<string, FilmHit>();
  let cancelled = false;
  for (let i = 0; i < seasons.length; i += cfg.chunk) {
    if (o.signal?.aborted) { cancelled = true; break; }
    const part = seasons.slice(i, i + cfg.chunk);
    const got0 = await Promise.all(part.map((s) => src.index(s)));
    part.forEach((s, k) => { if (!got0[k]) rebuild.push({ season: s, why: 'index' }); });
    const idxs = got0.filter((x): x is SeasonIndex => !!x);
    let masks: Record<number, Uint8Array> | undefined;
    const rows = new Map<number, Warehouse>();
    const area = q.area === undefined ? undefined : (o.alignment ?? DEFAULT_ALIGNMENT_CONFIG).areas.find((a) => a.id === q.area);
    if (q.player || q.area !== undefined || q.package !== undefined) {
      masks = {};
      for (const x of idxs) {
        const wh = src.rows ? await src.rows(x.season) : null;
        if (!wh || wh.plays.length !== x.rows) { rebuild.push({ season: x.season, why: 'rows' }); continue; }
        const ms: Uint8Array[] = [];
        if (q.player) ms.push(playerMask(wh, q.player.id, q.player.how ?? 'field'));
        if (q.area !== undefined) ms.push(area ? areaMask(wh, area, q.tries !== false) : new Uint8Array(wh.plays.length));
        if (q.package !== undefined) ms.push(packageMask(wh, q.package, o.packages ?? DEFAULT_PACKAGE_CONFIG, q.tries !== false));
        masks[x.season] = ms.length === 1 ? ms[0]! : ms[0]!.map((_, k) => ms.every((m) => m[k]) ? 1 : 0);
        rows.set(x.season, wh);
      }
    }
    let got: ListResult | null = null;
    for (const side of sides) {
      const r = await scan(idxs, { ...base, filters: [...filters, ...side], ...(masks ? { masks } : {}) }, icfg);
      got = got ? { ...mergeLists(got, r, limit), scanned: got.scanned } : r;
    }
    acc = mergeLists(acc, got!, limit);
    const by = new Map(idxs.map((x) => [x.season, x]));
    const next = new Map<string, FilmHit>();
    for (const h of acc.hits) {
      const k = `${h.season}:${h.row}`, x = by.get(h.season);
      next.set(k, made.get(k) ?? hitOf(src.id, x!, h, dict, rows.get(h.season)));
    }
    made = next;
    looked.push(...idxs.map((x) => x.season));
    o.onProgress?.(Math.min(1, (i + cfg.chunk) / seasons.length));
  }
  for (const s of acc.ungraded) if (!rebuild.some((r) => r.season === s)) rebuild.push({ season: s, why: 'grade' });
  rebuild.sort((a, b) => a.season - b.season);
  const hits = acc.hits.map((h) => made.get(`${h.season}:${h.row}`)!);
  return { hits, range, seasons: looked, scanned: acc.scanned, matched: acc.matched, rebuild, cancelled };
}

