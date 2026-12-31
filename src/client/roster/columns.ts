/**
 * The Stats side of Roster's player table (pure): the grader's model (vendor/nfl_data) turned into columns beside the
 * ratings, so they sort, filter and work in formulas like any other. The vendor's PLAYER_TABLE and PLAYER_BASIC decide
 * which columns a position shows. A player with no number has NaN (shown as a dash): nothing is filled in.
 */
import { config as PKG, type ModelOutput } from '../../../vendor/nfl_data/index.ts';
import type { PlayerColumnDef, PositionGroup, StatKey } from '../../../vendor/nfl_data/model/config.ts';
import { withColumns, type ColumnDef, type Table, type View } from '../../franchise/explore';
import type { Position } from '../../franchise';
import type { StatColumns } from '../../league/warehouse/lines';
import { GROUP_OF, KICK_COLUMNS, KICK_VIEW, LOG_SHORT, OVERVIEW, STAT_SHORT, type KickColumn, type StatsSide } from './config';

export const STAT_PREFIX = 'st_';
const logId = (title: string): string => `${STAT_PREFIX}${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
const statId = (key: string): string => `${STAT_PREFIX}${key}`;
/** Table columns that come from PLAYER_TABLE.columns. */
const PLAIN = ['score', 'games', 'snapPct', 'ppr', 'pprPerGame', 'pprRank'] as const;

function numeric(id: string, label: string, short: string, decimals: number, lower: boolean): ColumnDef {
  return { id, label, short, group: 'season', kind: 'num', better: lower ? 'low' : 'high', format: decimals ? 'dec' : 'int', decimals, blurb: label };
}

/** Every stat column there is (the same list for every league and season, so saved views always find them). */
export function statDefs(): ColumnDef[] {
  const out = new Map<string, ColumnDef>();
  for (const k of PLAIN) {
    const d: PlayerColumnDef = PKG.PLAYER_TABLE.columns[k];
    out.set(statId(k), numeric(statId(k), d.title, k === 'score' ? 'Scr' : d.label, d.decimals, !!d.lowerIsBetter));
  }
  for (const cols of Object.values(PKG.GAME_LOG.columns)) {
    for (const c of cols) if (!c.key) out.set(logId(c.title), numeric(logId(c.title), c.title, LOG_SHORT[c.title] ?? c.label, c.decimals, PKG.PLAYER_BASIC.lowerIsBetter.includes(c.title)));
  }
  for (const [key, d] of Object.entries(PKG.STATS)) out.set(statId(key), numeric(statId(key), d.label, STAT_SHORT[key as StatKey], d.decimals, !!d.lowerIsBetter));
  for (const [k, d] of Object.entries(KICK_COLUMNS)) out.set(statId(k), numeric(statId(k), d.label, d.short, d.decimals, false));
  return [...out.values()];
}

/** A man's regular season as the play log counted it (`PlayerSeason`): his games and his kicks. */
export type KickRow = Pick<StatColumns, 'fg_att' | 'fg_made' | 'fg_long' | 'pat_att' | 'pat_made' | 'punts' | 'punt_yards' | 'punt_long'> & { games: number };

/** His kicking columns, only for what he kicked: a man who never tried one has a dash, not a zero. */
export function kickValues(r: KickRow): Partial<Record<KickColumn, number>> {
  return {
    ...(r.fg_att ? { fg: r.fg_made, fga: r.fg_att, fg_pct: (100 * r.fg_made) / r.fg_att, ...(r.fg_long ? { fg_long: r.fg_long } : {}) } : {}),
    ...(r.pat_att ? { xp: r.pat_made, xpa: r.pat_att } : {}),
    // The longest punt is a newer column than the rest: a season kept from before it has none.
    ...(r.punts ? { punts: r.punts, punt_avg: r.punt_yards / r.punts, ...(r.punt_long ? { punt_long: r.punt_long } : {}) } : {}),
  };
}

/** Each player's numbers by column id. */
export function statValues(out: ModelOutput): Map<string, Map<string, number>> {
  const all = new Map<string, Map<string, number>>();
  const of = (id: string): Map<string, number> => { let m = all.get(id); if (!m) all.set(id, (m = new Map())); return m; };
  for (const p of out.profiles) {
    if (!p.log.length) continue;
    const m = of(p.id);
    m.set(statId('games'), p.log.length);
    const snaps = p.log.map((r) => r.snapPct).filter((x): x is number => x !== null);
    if (snaps.length) m.set(statId('snapPct'), snaps.reduce((a, b) => a + b, 0) / snaps.length);
    PKG.GAME_LOG.columns[p.kind].forEach((c, i) => {
      const total = p.log.reduce((a, r) => a + (r.v[i] ?? 0), 0);
      if (!c.key) m.set(logId(c.title), total);
      else if (c.key === 'ppr') { m.set(statId('ppr'), total); m.set(statId('pprPerGame'), total / p.log.length); }
    });
  }
  const ranked = new Map<PositionGroup, { id: string; ppr: number }[]>();
  for (const p of out.players) {
    const m = of(p.id);
    m.set(statId('score'), p.scores.production);
    for (const s of p.stats) m.set(statId(s.key), s.value);
    const ppr = m.get(statId('pprPerGame'));
    if (ppr !== undefined) { const list = ranked.get(p.group) ?? []; list.push({ id: p.id, ppr }); ranked.set(p.group, list); }
  }
  for (const list of ranked.values()) list.sort((a, b) => b.ppr - a.ppr).forEach((r, i) => of(r.id).set(statId('pprRank'), i + 1));
  return all;
}

/** The table with every stat column added (all blank without a model). `kicks`: the season's kickers and punters (./data.ts `kicksOf`). */
export function withStats(base: Table, out: ModelOutput | null, kicks: ReadonlyMap<string, KickRow> | null = null): Table {
  const values = out ? statValues(out) : new Map<string, Map<string, number>>();
  if (out) for (const [id, r] of kicks ?? []) {
    const m = values.get(id) ?? new Map<string, number>();
    for (const [k, v] of Object.entries(kickValues(r))) m.set(statId(k), v);
    // The grader counts no games for a man who only kicked.
    if (!m.has(statId('games'))) m.set(statId('games'), r.games);
    values.set(id, m);
  }
  return withColumns(base, statDefs().map((def) => {
    const a = new Float64Array(base.n).fill(NaN);
    base.ids.forEach((id, i) => { const v = values.get(id)?.get(def.id); if (v !== undefined) a[i] = v; });
    return { def, values: a };
  }));
}

export type StatSet = string;
export const STAT_SETS = (): { id: StatSet; label: string }[] => PKG.PLAYER_TABLE.stats.map((id) => ({ id, label: PKG.PLAYER_TABLE.sets[id]!.label }));

const groupsOf = (positions: readonly string[]): PositionGroup[] => [...new Set(positions.map((p) => GROUP_OF[p as Position]).filter((g): g is PositionGroup => !!g))];

/** A group's basic game-log titles, PLAYER_BASIC.lead first. */
function basicTitles(group: PositionGroup): string[] {
  const titles = PKG.GAME_LOG.columns[PKG.LOG_KIND_BY_GROUP[group]].filter((c) => !c.key).map((c) => c.title);
  const lead = PKG.PLAYER_BASIC.lead[group] ?? [];
  const rank = (t: string): number => (lead.includes(t) ? lead.indexOf(t) : lead.length);
  return [...titles].sort((a, b) => rank(a) - rank(b));
}

export interface SideColumns { columns: string[]; sort: View['sort'] }

/** The Stats side's columns and opening sort for the positions picked (none: an overview of everyone). */
export function statColumns(positions: readonly string[], setId: StatSet): SideColumns {
  const set = PKG.PLAYER_TABLE.sets[setId] ?? PKG.PLAYER_TABLE.sets[PKG.PLAYER_TABLE.stats[0]!]!;
  const groups = groupsOf(positions), any = positions.length === 0;
  const stats = any ? OVERVIEW.stats : groups.flatMap((g) => Object.keys(PKG.POSITIONS[g].weights) as StatKey[]);
  const log = any ? OVERVIEW.log : groups.flatMap(basicTitles);
  const cols = set.columns.flatMap((c) => (c === 'log' ? log.map(logId) : c === 'stats' ? stats.map(statId) : [statId(c)]));
  const kicks = positions.flatMap((p) => KICK_VIEW[p as Position] ?? []);
  // Kickers and punters alone: their kicks and nothing of the grader's.
  if (kicks.length && !groups.length && positions.every((p) => KICK_VIEW[p as Position])) return { columns: ['pos', 'team', statId('games'), ...kicks.map(statId)], sort: { by: 'col', col: statId(kicks[0]!), dir: 'desc' } };
  const first = groups[0];
  const sortId = set.sort === 'log' ? (first ? logId(PKG.PLAYER_BASIC.sort[first]) : statId('score'))
    : set.sort === 'stats' ? statId('score') : statId(set.sort);
  const lower = statDefs().find((d) => d.id === sortId)?.better === 'low';
  // Everyone together: the score leads, so the opening sort is a column you can see.
  return { columns: [...new Set(['pos', 'team', ...(any && set.sort === 'log' ? [statId('score')] : []), ...cols, ...kicks.map(statId)])], sort: { by: 'col', col: sortId, dir: lower ? 'asc' : 'desc' } };
}

/** Which side a view belongs to: any stat column shown makes it a Stats view. */
export const sideOf = (v: Pick<View, 'columns'>): StatsSide => (v.columns.some((c) => c.startsWith(STAT_PREFIX)) ? 'stats' : 'ratings');

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Positions change on the Stats side: columns and sort that were the automatic ones follow them. */
export function followPositions(next: View, prevPositions: readonly string[], nextPositions: readonly string[], setId: StatSet): View {
  if (sideOf(next) !== 'stats' || same(prevPositions, nextPositions)) return next;
  const was = statColumns(prevPositions, setId), now = statColumns(nextPositions, setId);
  return { ...next, columns: same(next.columns, was.columns) ? now.columns : next.columns, sort: same(next.sort, was.sort) ? now.sort : next.sort };
}

/** What each side remembers while the other shows. */
export type SideMemo = Pick<View, 'columns' | 'sort' | 'name'>;

/**
 * The Stats | Ratings toggle: the column set and its sort swap; filters, formulas and everything else stay. The side
 * left is remembered in the returned memo.
 */
export function flipView(view: View, to: StatsSide, memo: Partial<Record<StatsSide, SideMemo>>, fresh: SideMemo): { view: View; memo: Partial<Record<StatsSide, SideMemo>> } {
  const from = sideOf(view);
  if (from === to) return { view, memo };
  const next = memo[to] ?? fresh;
  return { view: { ...view, columns: next.columns, sort: next.sort, name: next.name }, memo: { ...memo, [from]: { columns: view.columns, sort: view.sort, name: view.name } } };
}
