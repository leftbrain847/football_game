/**
 * Player production: one row per player per game (`player_week`) and per season (`player_season`, the sum of his
 * weeks), named after nflverse's player stats where a column means the same thing, so tools built for those tables
 * (J's NFL Data app) can read the sim's league as they would nflverse's (docs/player-lines.md). The direction is one
 * way: sim → those tables. No real people or stats ever come into the game. `source` is always 'sim'. Pure.
 *
 * Every number is counted, never estimated: the stats come from each game's box score (the engine's own events,
 * src/franchise/career/stats.ts) and the snaps from the play log's units (who was on the field for each scrimmage snap
 * and try, on offense or defense). Fantasy points and rates are worked out when read, not stored. Columns the sim
 * can't count yet (targets, fumbles, two-point conversions, return yards, kicking) are absent, not zero.
 *
 * Storage (the plays store): a season's weeks are the `weeks` chunk (evictable with the rows: a re-sim of the season
 * makes them again), its season lines the `lines` chunk, kept forever. All names live in `STAT_FIELDS` and the row
 * types below: rename there.
 */
import { STAT_KEYS, type StatKey, type StatLine } from '../../franchise/career/stats';
import { COL, type Warehouse } from '../playlog';
import { ByteReader, ByteWriter, readColumn, readJson, writeColumn, writeJson } from './bits';

/** Each stored stat: its column (nflverse's name where there is one) and the box-score key it is counted from. */
export const STAT_FIELDS = [
  { col: 'completions', from: 'pc' }, { col: 'attempts', from: 'pa' }, { col: 'passing_yards', from: 'py' }, { col: 'passing_tds', from: 'pt' },
  { col: 'interceptions', from: 'pi' }, { col: 'carries', from: 'ra' }, { col: 'rushing_yards', from: 'ry' }, { col: 'rushing_tds', from: 'rt' },
  { col: 'receptions', from: 'rc' }, { col: 'receiving_yards', from: 'cy' }, { col: 'receiving_tds', from: 'ct' },
  { col: 'def_tackles', from: 'tk' }, { col: 'def_sacks', from: 'sk' }, { col: 'def_interceptions', from: 'ik' },
  // The sim's own (no nflverse column).
  { col: 'broken_tackles', from: 'bt' }, { col: 'moves_won', from: 'mv' },
] as const satisfies readonly { col: string; from: StatKey }[];
export type StatColumn = (typeof STAT_FIELDS)[number]['col'];
export type StatColumns = Record<StatColumn, number>;

/** Regular season or playoffs, as nflverse's `season_type`. */
export type SeasonType = 'REG' | 'POST';

/** One player's game. `week`: the schedule week (1-based); playoff games `PLAYOFF_WEEK` + round (season.ts). */
export interface PlayerWeek extends StatColumns {
  source: string;
  season: number;
  week: number;
  season_type: SeasonType;
  player_id: string;
  player_display_name: string;
  position: string;
  recent_team: string;
  opponent_team: string;
  offense_snaps: number;
  defense_snaps: number;
}

/** One player's season: his weeks summed (`games`: games he was in; `recent_team`: his team in his last game). */
export interface PlayerSeason extends StatColumns {
  source: string;
  season: number;
  season_type: SeasonType;
  player_id: string;
  player_display_name: string;
  position: string;
  recent_team: string;
  age: number;
  games: number;
  offense_snaps: number;
  defense_snaps: number;
}

/** Who a player is, as the season began (retired players drop out of the franchise, so the season keeps it). */
export interface PlayerInfo { name: string; pos: string; born: number }

/** Every row's `source`: the sim is the only one (export tables keep the column so consumers can tell sim data apart). */
export const LINES_SOURCE = 'sim' as const;

/** Playoff games' weeks start here (season.ts `PLAYOFF_WEEK`; repeated so this file stays free of the season code). */
const POST_WEEK = 100;

const statsOf = (line: StatLine | undefined): StatColumns => Object.fromEntries(STAT_FIELDS.map((f) => [f.col, line?.[f.from] ?? 0])) as StatColumns;
export const lineOfStats = (s: Partial<StatColumns>): StatLine => { const l: StatLine = {}; for (const f of STAT_FIELDS) if (s[f.col]) l[f.from] = s[f.col]; return l; };

/**
 * A game's player rows from its box score and its play log: who was on the field (off/def snaps, and so his team in
 * this game), and his line. Players with a line or a snap.
 */
export function playerWeeksOf(g: { season: number; week: number; home: string; away: string; box: { lines: Record<string, StatLine> } }, log: Warehouse, info: Record<string, PlayerInfo>): PlayerWeek[] {
  const off: Record<string, number> = {}, def: Record<string, number> = {}, team: Record<string, string> = {};
  for (const r of log.plays) {
    if (r[COL.kind]! > 1) continue;
    const gm = log.games[r[COL.game]!], o = r[COL.offense] === 0 ? gm?.home ?? g.home : gm?.away ?? g.away, d = o === g.home ? g.away : g.home;
    for (const k of log.units[r[COL.unitO]!] ?? []) if (k >= 0) { const id = log.players[k]!.id; off[id] = (off[id] ?? 0) + 1; team[id] = o; }
    for (const k of log.units[r[COL.unitD]!] ?? []) if (k >= 0) { const id = log.players[k]!.id; def[id] = (def[id] ?? 0) + 1; team[id] = d; }
  }
  const ids = [...new Set([...Object.keys(g.box.lines), ...Object.keys(off), ...Object.keys(def)])].sort();
  return ids.map((id) => {
    const t = team[id] ?? '', p = info[id];
    return {
      source: LINES_SOURCE, season: g.season, week: g.week, season_type: g.week >= POST_WEEK ? 'POST' : 'REG', player_id: id, player_display_name: p?.name ?? '', position: p?.pos ?? '',
      recent_team: t, opponent_team: t === g.home ? g.away : t === g.away ? g.home : '', offense_snaps: off[id] ?? 0, defense_snaps: def[id] ?? 0, ...statsOf(g.box.lines[id]),
    };
  });
}

/** A season's lines from its weeks (one row per player and season type), in player order. */
export function playerSeasonsOf(weeks: readonly PlayerWeek[], info: Record<string, PlayerInfo> = {}): PlayerSeason[] {
  const by = new Map<string, PlayerSeason>();
  const sorted = [...weeks].sort((a, b) => a.week - b.week);
  for (const w of sorted) {
    const k = `${w.player_id}|${w.season_type}`;
    let s = by.get(k);
    if (!s) {
      const born = info[w.player_id]?.born;
      s = { source: w.source, season: w.season, season_type: w.season_type, player_id: w.player_id, player_display_name: w.player_display_name, position: w.position, recent_team: w.recent_team, age: born ? w.season - born : 0, games: 0, offense_snaps: 0, defense_snaps: 0, ...statsOf(undefined) };
      by.set(k, s);
    }
    s.games++;
    s.offense_snaps += w.offense_snaps;
    s.defense_snaps += w.defense_snaps;
    if (w.recent_team) s.recent_team = w.recent_team;
    for (const f of STAT_FIELDS) s[f.col] += w[f.col];
  }
  return [...by.values()].sort((a, b) => (a.player_id < b.player_id ? -1 : a.player_id > b.player_id ? 1 : a.season_type < b.season_type ? 1 : -1));
}

// --- storage --------------------------------------------------------------------------------------------------------

/** Number columns as stored, after the text ones (player, team, opponent, position: per-chunk name lists). */
const NUM = ['season', 'week', 'post', 'age', 'games', 'offense_snaps', 'defense_snaps', ...STAT_FIELDS.map((f) => f.col)] as const;
type Num = (typeof NUM)[number];
const TEXT = ['player_id', 'player_display_name', 'position', 'recent_team', 'opponent_team'] as const;
type Text = (typeof TEXT)[number];
const LINES_FORMAT = 1;

type AnyRow = Partial<PlayerWeek & PlayerSeason>;

/** Rows (weeks or seasons) as bytes: each text column as ids into its own list, each number column bit-packed. */
export function packLines(kind: 'weeks' | 'seasons', rows: readonly AnyRow[]): Uint8Array {
  const w = new ByteWriter();
  w.byte(LINES_FORMAT);
  w.byte(kind === 'weeks' ? 0 : 1);
  w.uvarint(rows.length);
  const lists: Record<Text, string[]> = { player_id: [], player_display_name: [], position: [], recent_team: [], opponent_team: [] };
  const ids: Record<Text, Uint32Array> = Object.fromEntries(TEXT.map((t) => [t, new Uint32Array(rows.length)])) as Record<Text, Uint32Array>;
  for (const t of TEXT) {
    const m = new Map<string, number>(), list = lists[t];
    rows.forEach((r, i) => { const v = String(r[t] ?? ''); let k = m.get(v); if (k === undefined) { k = list.push(v) - 1; m.set(v, k); } ids[t][i] = k; });
  }
  writeJson(w, { source: rows[0]?.source ?? LINES_SOURCE, lists });
  for (const t of TEXT) writeColumn(w, ids[t]);
  for (const c of NUM) writeColumn(w, rows.map((r) => (c === 'post' ? (r.season_type === 'POST' ? 1 : 0) : Number((r as Record<string, unknown>)[c] ?? 0))));
  return w.done();
}

export function unpackLines(b: Uint8Array): { kind: 'weeks'; rows: PlayerWeek[] } | { kind: 'seasons'; rows: PlayerSeason[] } {
  const r = new ByteReader(b);
  const v = r.byte();
  if (v !== LINES_FORMAT) throw new Error(`warehouse: lines format ${v} unknown`);
  const kind = r.byte() === 0 ? 'weeks' : 'seasons', n = r.uvarint();
  const head = readJson<{ source: string; lists: Record<Text, string[]> }>(r);
  const text = {} as Record<Text, Int32Array>, num = {} as Record<Num, Int32Array>;
  for (const t of TEXT) { text[t] = new Int32Array(n); readColumn(r, text[t]); }
  for (const c of NUM) { num[c] = new Int32Array(n); readColumn(r, num[c]); }
  const rows = Array.from({ length: n }, (_, i) => {
    const o: Record<string, unknown> = { source: head.source };
    for (const t of TEXT) o[t] = head.lists[t][text[t][i]!];
    for (const c of NUM) if (c !== 'post') o[c] = num[c][i];
    o['season_type'] = num.post[i] ? 'POST' : 'REG';
    if (kind === 'weeks') { delete o['age']; delete o['games']; } else { delete o['week']; delete o['opponent_team']; }
    return o;
  });
  return kind === 'weeks' ? { kind, rows: rows as unknown as PlayerWeek[] } : { kind, rows: rows as unknown as PlayerSeason[] };
}

// --- rates and fantasy ----------------------------------------------------------------------------------------------

/** Rate stats of a row (null when the denominator is 0). */
export function rateOf(s: StatColumns & { games?: number }): Record<'completion_pct' | 'yards_per_attempt' | 'yards_per_carry' | 'yards_per_reception' | 'passing_td_pct' | 'interception_pct' | 'scrimmage_yards_per_game', number | null> {
  const per = (a: number, b: number | undefined): number | null => (b ? a / b : null);
  return {
    completion_pct: per(100 * s.completions, s.attempts), yards_per_attempt: per(s.passing_yards, s.attempts), yards_per_carry: per(s.rushing_yards, s.carries),
    yards_per_reception: per(s.receiving_yards, s.receptions), passing_td_pct: per(100 * s.passing_tds, s.attempts), interception_pct: per(100 * s.interceptions, s.attempts),
    scrimmage_yards_per_game: per(s.rushing_yards + s.receiving_yards, s.games),
  };
}

/** Fantasy scoring: points per unit of each stat column (only what the box score counts: no fumbles or two-pointers yet). */
export type FantasyScoring = Partial<Record<StatColumn, number>>;

export const FANTASY_SCORING = {
  standard: { passing_yards: 0.04, passing_tds: 4, interceptions: -2, rushing_yards: 0.1, rushing_tds: 6, receiving_yards: 0.1, receiving_tds: 6 },
  halfPpr: { passing_yards: 0.04, passing_tds: 4, interceptions: -2, rushing_yards: 0.1, rushing_tds: 6, receiving_yards: 0.1, receiving_tds: 6, receptions: 0.5 },
  ppr: { passing_yards: 0.04, passing_tds: 4, interceptions: -2, rushing_yards: 0.1, rushing_tds: 6, receiving_yards: 0.1, receiving_tds: 6, receptions: 1 },
} as const satisfies Record<string, FantasyScoring>;

export type FantasyFormat = keyof typeof FANTASY_SCORING;

/** A row's fantasy points under a scoring (rounded to hundredths). */
export function fantasyPoints(s: Partial<StatColumns>, scoring: FantasyScoring = FANTASY_SCORING.ppr): number {
  let p = 0;
  for (const [k, v] of Object.entries(scoring)) p += (s[k as StatColumn] ?? 0) * (v ?? 0);
  return Math.round(p * 100) / 100;
}

/** nflverse's two fantasy columns on a row. */
export const withFantasy = <T extends Partial<StatColumns>>(row: T): T & { fantasy_points: number; fantasy_points_ppr: number } =>
  ({ ...row, fantasy_points: fantasyPoints(row, FANTASY_SCORING.standard), fantasy_points_ppr: fantasyPoints(row, FANTASY_SCORING.ppr) });

/** Every box-score key has a column (a test holds it). */
export const unmappedStats = (): StatKey[] => STAT_KEYS.filter((k) => !STAT_FIELDS.some((f) => f.from === k));
