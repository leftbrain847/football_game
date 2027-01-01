/**
 * Player production: one row per player per game (`player_week`) and per season (`player_season`, the sum of his
 * weeks), named after nflverse's player stats where a column means the same thing, so tools built for those tables
 * (J's NFL Data app) can read the sim's league as they would nflverse's (docs/player-lines.md). The direction is one
 * way: sim → those tables. No real people or stats ever come into the game. `source` is always 'sim'. Pure.
 *
 * Every number is counted, never estimated: the stats come from each game's box score (the engine's own events,
 * src/franchise/career/stats.ts) and the snaps from the play log's units (who was on the field for each scrimmage snap
 * and try, on offense or defense), plus what the log's rows show (`LOG_FIELDS`: lost fumbles, two-point tries, sacks
 * taken, kicking and punting). Fantasy points and rates are worked out when read, not stored. Columns the sim can't
 * count yet (targets, fumbles not lost, returns: the log has no returner) are absent.
 *
 * Storage (the plays store): a season's weeks are the `weeks` chunk (evictable with the rows: a re-sim of the season
 * makes them again), its season lines the `lines` chunk, kept forever. All names live in `STAT_FIELDS` and the row
 * types below: rename there.
 */
import { FG_BANDS, STAT_KEYS, type StatKey, type StatLine } from '../../franchise/career/stats';
import { COL, KICK_FLAGS, PLAY_KINDS, returnIdOf, type Warehouse } from '../playlog';
import { PLAY_TYPES, playTypeOf } from './season_index';
import { SERIES_OUTCOMES } from '../../../engine/src/series/series';
import { ByteReader, ByteWriter, readColumn, readJson, writeColumn, writeJson } from './bits';
import { gameRole, mostPlayed, type ChartRole } from '../production/role';
import { POSITION_SPECS, type Position } from '../../franchise/positions';

/** Each stored stat: its column (nflverse's name where there is one) and the box-score key it is counted from. */
export const STAT_FIELDS = [
  { col: 'completions', from: 'pc' }, { col: 'attempts', from: 'pa' }, { col: 'passing_yards', from: 'py' }, { col: 'passing_tds', from: 'pt' },
  { col: 'interceptions', from: 'pi' }, { col: 'carries', from: 'ra' }, { col: 'rushing_yards', from: 'ry' }, { col: 'rushing_tds', from: 'rt' },
  { col: 'receptions', from: 'rc' }, { col: 'receiving_yards', from: 'cy' }, { col: 'receiving_tds', from: 'ct' },
  { col: 'def_tackles', from: 'tk' }, { col: 'def_sacks', from: 'sk' }, { col: 'def_interceptions', from: 'ik' },
  // The sim's own (no nflverse column).
  { col: 'broken_tackles', from: 'bt' }, { col: 'moves_won', from: 'mv' },
  { col: 'jukes', from: 'jk' }, { col: 'jukes_won', from: 'jkw' }, { col: 'spins', from: 'sn' }, { col: 'spins_won', from: 'snw' },
  { col: 'stiff_arms', from: 'sa' }, { col: 'stiff_arms_won', from: 'saw' }, { col: 'trucks', from: 'tr' }, { col: 'trucks_won', from: 'trw' },
  { col: 'hurdles', from: 'hd' }, { col: 'hurdles_won', from: 'hdw' }, { col: 'def_beaten_by_move', from: 'mb' }, { col: 'def_moves_stopped', from: 'ms' },
] as const satisfies readonly { col: string; from: StatKey }[];

/**
 * Stats counted from the play log's rows (`logStatsOf`), not the box score: who carried on a lost fumble, two-point
 * tries, the kicker and punter on kick rows, sacks a passer took. `max`: a season keeps the longest, not the sum.
 * New counted stats (targets, QB hits, passes defended, forced fumbles…) are added here or to `STAT_FIELDS`; the
 * stored format names its columns, so older chunks read with the new columns absent (0).
 */
export const LOG_FIELDS = [
  { col: 'sacks', agg: 'sum' },
  { col: 'sack_fumbles_lost', agg: 'sum' }, { col: 'rushing_fumbles_lost', agg: 'sum' }, { col: 'receiving_fumbles_lost', agg: 'sum' },
  { col: 'passing_2pt_conversions', agg: 'sum' }, { col: 'rushing_2pt_conversions', agg: 'sum' }, { col: 'receiving_2pt_conversions', agg: 'sum' },
  { col: 'fg_made', agg: 'sum' }, { col: 'fg_att', agg: 'sum' }, { col: 'fg_missed', agg: 'sum' }, { col: 'fg_blocked', agg: 'sum' }, { col: 'fg_long', agg: 'max' },
  { col: 'pat_made', agg: 'sum' }, { col: 'pat_att', agg: 'sum' }, { col: 'pat_missed', agg: 'sum' }, { col: 'pat_blocked', agg: 'sum' },
  // The sim's own names (not checked against the contract yet).
  { col: 'punts', agg: 'sum' }, { col: 'punt_yards', agg: 'sum' }, { col: 'punt_long', agg: 'max' },
  // By distance (the box's bands, career/stats.ts `FG_BANDS`).
  { col: 'fg_att_0_29', agg: 'sum' }, { col: 'fg_made_0_29', agg: 'sum' }, { col: 'fg_att_30_39', agg: 'sum' }, { col: 'fg_made_30_39', agg: 'sum' },
  { col: 'fg_att_40_49', agg: 'sum' }, { col: 'fg_made_40_49', agg: 'sum' }, { col: 'fg_att_50', agg: 'sum' }, { col: 'fg_made_50', agg: 'sum' },
] as const satisfies readonly { col: string; agg: 'sum' | 'max' }[];

/** The box's kicking keys, each by the log column that counts the same kicks (one source for the tables: the log, which older seasons have too). */
export const KICK_COLUMNS = {
  fga: 'fg_att', fgm: 'fg_made', fgl: 'fg_long', f2a: 'fg_att_0_29', f2m: 'fg_made_0_29', f3a: 'fg_att_30_39', f3m: 'fg_made_30_39', f4a: 'fg_att_40_49', f4m: 'fg_made_40_49',
  f5a: 'fg_att_50', f5m: 'fg_made_50', xpa: 'pat_att', xpm: 'pat_made', pn: 'punts', pny: 'punt_yards', pnl: 'punt_long',
} as const satisfies Partial<Record<StatKey, (typeof LOG_FIELDS)[number]['col']>>;

export type BoxColumn = (typeof STAT_FIELDS)[number]['col'];
export type LogColumn = (typeof LOG_FIELDS)[number]['col'];
export type StatColumn = BoxColumn | LogColumn;
export type StatColumns = Record<StatColumn, number>;
/** Every stat column, in stored order. */
export const STAT_COLUMNS: readonly StatColumn[] = [...STAT_FIELDS.map((f) => f.col), ...LOG_FIELDS.map((f) => f.col)];
const MAX_COLUMNS = new Set<StatColumn>(LOG_FIELDS.filter((f) => f.agg === 'max').map((f) => f.col));

/** A field goal's distance from the line of scrimmage: the snap back and the end zone (yards). */
export const FG_DISTANCE = { snapYds: 7, endZoneYds: 10 };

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
  /** The role he played this game (src/league/production: his depth chart slot on the side he took most snaps). */
  position: string;
  /** His listed position (the roster's), kept alongside the role played. */
  listed_position: string;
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
  /** The role he played most this season (snaps by role played). */
  position: string;
  /** His listed position. */
  listed_position: string;
  recent_team: string;
  age: number;
  games: number;
  offense_snaps: number;
  defense_snaps: number;
}

/**
 * Who a player is, as the season began (retired players drop out of the franchise, so the season keeps it): `pos` his
 * listed position, `chart` where the season's depth chart uses him on each side (src/league/production `chartRoles`).
 */
export interface PlayerInfo { name: string; pos: string; born: number; chart?: ChartRole }

/** Every row's `source`: the sim is the only one (export tables keep the column so consumers can tell sim data apart). */
export const LINES_SOURCE = 'sim' as const;

/** Playoff games' weeks start here (season.ts `PLAYOFF_WEEK`; repeated so this file stays free of the season code). */
const POST_WEEK = 100;

const statsOf = (line: StatLine | undefined, logged?: Partial<Record<LogColumn, number>>): StatColumns => ({
  ...Object.fromEntries(STAT_FIELDS.map((f) => [f.col, line?.[f.from] ?? 0])),
  ...Object.fromEntries(LOG_FIELDS.map((f) => [f.col, logged?.[f.col] ?? 0])),
}) as StatColumns;
export const lineOfStats = (s: Partial<StatColumns>): StatLine => { const l: StatLine = {}; for (const f of STAT_FIELDS) if (s[f.col]) l[f.from] = s[f.col]; for (const [k, c] of Object.entries(KICK_COLUMNS) as [StatKey, keyof StatColumns][]) if (s[c]) l[k] = s[c]; return l; };

const KIND = { twoPoint: PLAY_KINDS.indexOf('twoPoint'), punt: PLAY_KINDS.indexOf('punt'), fieldGoal: PLAY_KINDS.indexOf('fieldGoal'), extraPoint: PLAY_KINDS.indexOf('extraPoint') };
const FUMBLE_LOST = SERIES_OUTCOMES.indexOf('fumbleLost'), PASS = PLAY_TYPES.indexOf('pass');
/** A two-point row's outcome when it was good (playlog: 2 = touchdown). */
const TRY_GOOD = 2;

/**
 * What a game's play log shows per player (`LOG_FIELDS`), with each player's team from the rows he appears in. The
 * passer is the offense's slot o0. A lost fumble goes to the first carrier: a pass play's receiver is a receiving
 * fumble, the passer's (or no carrier on a pass play: a strip before the throw) a sack fumble, else a rushing one.
 */
export function logStatsOf(log: Warehouse, teams: { home: string; away: string }): { stats: Record<string, Partial<Record<LogColumn, number>>>; team: Record<string, string> } {
  const stats: Record<string, Partial<Record<LogColumn, number>>> = {}, team: Record<string, string> = {};
  const add = (id: string | undefined, c: LogColumn, v = 1): void => { if (!id) return; const s = (stats[id] ??= {}); s[c] = MAX_COLUMNS.has(c) ? Math.max(s[c] ?? 0, v) : (s[c] ?? 0) + v; };
  const idAt = (unit: number, slot: number): string | undefined => { const k = log.units[unit]?.[slot]; return k !== undefined && k >= 0 ? log.players[k]?.id : undefined; };
  for (const r of log.plays) {
    const kind = r[COL.kind]!, offense = r[COL.offense] === 0 ? teams.home : teams.away;
    if (kind === KIND.fieldGoal || kind === KIND.extraPoint || kind === KIND.punt) {
      const k = r[COL.kicker]!, id = k >= 0 ? log.players[k]?.id : undefined;
      if (!id) continue;
      team[id] ??= offense;
      const f = r[COL.outcome]!, good = (f & KICK_FLAGS.good) !== 0, blocked = (f & KICK_FLAGS.blocked) !== 0;
      if (kind === KIND.punt) { add(id, 'punts'); const yds = Math.round(r[COL.kickYds]! / 100); add(id, 'punt_yards', yds); add(id, 'punt_long', yds); continue; }
      const fg = kind === KIND.fieldGoal;
      add(id, fg ? 'fg_att' : 'pat_att');
      add(id, fg ? (good ? 'fg_made' : 'fg_missed') : good ? 'pat_made' : 'pat_missed');
      if (blocked) add(id, fg ? 'fg_blocked' : 'pat_blocked');
      const yds = Math.round(r[COL.yardsToGoal]! + FG_DISTANCE.snapYds + FG_DISTANCE.endZoneYds);
      if (fg && good) add(id, 'fg_long', yds);
      const band = fg ? [...FG_BANDS].reverse().find((b) => yds >= b.from) : undefined;
      if (band) { add(id, KICK_COLUMNS[band.tried as keyof typeof KICK_COLUMNS]); if (good) add(id, KICK_COLUMNS[band.made as keyof typeof KICK_COLUMNS]); }
      continue;
    }
    // A kick run back is no scrimmage snap here either, as in the box score.
    if ((kind !== 0 && kind !== KIND.twoPoint) || returnIdOf(log, r)) continue;
    const unit = r[COL.unitO]!, carrierSlot = r[COL.carrier]!, passer = idAt(unit, 0);
    const pass = playTypeOf(log.families[r[COL.family]!] ?? '') === PASS;
    const carrier = carrierSlot >= 0 && carrierSlot < 11 ? idAt(unit, carrierSlot) : undefined;
    if (kind === KIND.twoPoint) {
      if (r[COL.outcome] !== TRY_GOOD) continue;
      if (pass && carrier && carrier !== passer) { add(passer, 'passing_2pt_conversions'); add(carrier, 'receiving_2pt_conversions'); }
      else add(carrier ?? passer, 'rushing_2pt_conversions');
      continue;
    }
    if (r[COL.outcome] === FUMBLE_LOST) {
      if (pass && (!carrier || carrier === passer)) add(passer, 'sack_fumbles_lost');
      else if (pass) add(carrier, 'receiving_fumbles_lost');
      else add(carrier, 'rushing_fumbles_lost');
    }
  }
  return { stats, team };
}

/**
 * A game's player rows from its box score and its play log: who was on the field (off/def snaps, and so his team in
 * this game), and his line. Players with a line or a snap.
 */
export function playerWeeksOf(g: { season: number; week: number; home: string; away: string; box: { lines: Record<string, StatLine> } }, log: Warehouse, info: Record<string, PlayerInfo>): PlayerWeek[] {
  const off: Record<string, number> = {}, def: Record<string, number> = {}, team: Record<string, string> = {};
  for (const r of log.plays) {
    if (r[COL.kind]! > 1 || returnIdOf(log, r)) continue;
    const gm = log.games[r[COL.game]!], o = r[COL.offense] === 0 ? gm?.home ?? g.home : gm?.away ?? g.away, d = o === g.home ? g.away : g.home;
    for (const k of log.units[r[COL.unitO]!] ?? []) if (k >= 0) { const id = log.players[k]!.id; off[id] = (off[id] ?? 0) + 1; team[id] = o; }
    for (const k of log.units[r[COL.unitD]!] ?? []) if (k >= 0) { const id = log.players[k]!.id; def[id] = (def[id] ?? 0) + 1; team[id] = d; }
  }
  const logged = logStatsOf(log, g);
  for (const [id, t] of Object.entries(logged.team)) team[id] ??= t;
  // Sacks a passer took: the other side's sacks in the box, to the team's passer with the most attempts (else the
  // one who took the most snaps at o0).
  for (const side of [g.home, g.away]) {
    const other = side === g.home ? g.away : g.home;
    const taken = Object.entries(g.box.lines).reduce((n, [id, l]) => n + (team[id] === other ? l.sk ?? 0 : 0), 0);
    if (!taken) continue;
    const qb = Object.entries(g.box.lines).filter(([id, l]) => team[id] === side && (l.pa ?? 0) > 0).sort((a, b) => (b[1].pa ?? 0) - (a[1].pa ?? 0) || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? passerOf(log, side === g.home ? 0 : 1);
    if (qb) { const s = (logged.stats[qb] ??= {}); s.sacks = (s.sacks ?? 0) + taken; team[qb] ??= side; }
  }
  const ids = [...new Set([...Object.keys(g.box.lines), ...Object.keys(off), ...Object.keys(def), ...Object.keys(logged.stats)])].sort();
  return ids.map((id) => {
    const t = team[id] ?? '', p = info[id], l = g.box.lines[id];
    // The role he played (src/league/production): the chart's slot on the side he took most snaps.
    const listed = p?.pos && p.pos in POSITION_SPECS ? (p.pos as Position) : undefined;
    const role = gameRole(listed, p?.chart, { off: off[id] ?? 0, def: def[id] ?? 0 }, { pass: l?.pa ?? 0, carry: l?.ra ?? 0, catch: l?.rc ?? 0 }).main;
    return {
      source: LINES_SOURCE, season: g.season, week: g.week, season_type: g.week >= POST_WEEK ? 'POST' : 'REG', player_id: id, player_display_name: p?.name ?? '', position: role ?? p?.pos ?? '', listed_position: p?.pos ?? '',
      recent_team: t, opponent_team: t === g.home ? g.away : t === g.away ? g.home : '', offense_snaps: off[id] ?? 0, defense_snaps: def[id] ?? 0, ...statsOf(g.box.lines[id], logged.stats[id]),
    };
  });
}

/** The player who took the most scrimmage snaps at o0 for this side (0 home, 1 away). */
function passerOf(log: Warehouse, side: number): string | undefined {
  const n = new Map<string, number>();
  for (const r of log.plays) {
    if (r[COL.kind] !== 0 || r[COL.offense] !== side || returnIdOf(log, r)) continue;
    const k = log.units[r[COL.unitO]!]?.[0];
    if (k !== undefined && k >= 0) { const id = log.players[k]!.id; n.set(id, (n.get(id) ?? 0) + 1); }
  }
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
}

/** The snaps a week's row took at its role played (the snaps on that role's side). */
const roleSnaps = (w: Pick<PlayerWeek, 'position' | 'offense_snaps' | 'defense_snaps'>): number => {
  const side = POSITION_SPECS[w.position as Position]?.side;
  return side === 'offense' ? w.offense_snaps : side === 'defense' ? w.defense_snaps : w.offense_snaps + w.defense_snaps;
};

/** A season's lines from its weeks (one row per player and season type), in player order; `position` the role he played most. */
export function playerSeasonsOf(weeks: readonly PlayerWeek[], info: Record<string, PlayerInfo> = {}): PlayerSeason[] {
  const by = new Map<string, PlayerSeason>(), roles = new Map<string, { role: string; snaps: number }[]>();
  const sorted = [...weeks].sort((a, b) => a.week - b.week);
  for (const w of sorted) {
    const k = `${w.player_id}|${w.season_type}`;
    let s = by.get(k);
    if (!s) {
      const born = info[w.player_id]?.born;
      s = { source: w.source, season: w.season, season_type: w.season_type, player_id: w.player_id, player_display_name: w.player_display_name, position: w.position, listed_position: w.listed_position ?? w.position, recent_team: w.recent_team, age: born ? w.season - born : 0, games: 0, offense_snaps: 0, defense_snaps: 0, ...statsOf(undefined) };
      by.set(k, s);
    }
    s.games++;
    (roles.get(k) ?? roles.set(k, []).get(k)!).push({ role: w.position, snaps: roleSnaps(w) });
    s.offense_snaps += w.offense_snaps;
    s.defense_snaps += w.defense_snaps;
    if (w.recent_team) s.recent_team = w.recent_team;
    for (const c of STAT_COLUMNS) s[c] = MAX_COLUMNS.has(c) ? Math.max(s[c], w[c] ?? 0) : s[c] + (w[c] ?? 0);
  }
  for (const [k, s] of by) s.position = mostPlayed(roles.get(k) ?? [], s.listed_position) ?? s.position;
  return [...by.values()].sort((a, b) => (a.player_id < b.player_id ? -1 : a.player_id > b.player_id ? 1 : a.season_type < b.season_type ? 1 : -1));
}

// --- storage --------------------------------------------------------------------------------------------------------

/** Number columns as stored, after the text ones (player, team, opponent, position: per-chunk name lists). */
/** Number columns as stored: these, then every stat column (the header names them, so new stats slot in). */
const BASE_NUM = ['season', 'week', 'post', 'age', 'games', 'offense_snaps', 'defense_snaps'] as const;
const NUM: readonly string[] = [...BASE_NUM, ...STAT_COLUMNS];
/** Format 1 stored the box columns only, without naming them. */
const NUM_V1: readonly string[] = [...BASE_NUM, ...STAT_FIELDS.map((f) => f.col)];
const TEXT = ['player_id', 'player_display_name', 'position', 'recent_team', 'opponent_team', 'listed_position'] as const;
type Text = (typeof TEXT)[number];
/** Formats 1 and 2 had no `listed_position` (read back as the position). */
const TEXT_V2 = TEXT.slice(0, 5);
const LINES_FORMAT = 3;

type AnyRow = Partial<PlayerWeek & PlayerSeason>;

/** Rows (weeks or seasons) as bytes: each text column as ids into its own list, each number column bit-packed. */
export function packLines(kind: 'weeks' | 'seasons', rows: readonly AnyRow[]): Uint8Array {
  const w = new ByteWriter();
  w.byte(LINES_FORMAT);
  w.byte(kind === 'weeks' ? 0 : 1);
  w.uvarint(rows.length);
  const lists: Record<Text, string[]> = { player_id: [], player_display_name: [], position: [], recent_team: [], opponent_team: [], listed_position: [] };
  const ids: Record<Text, Uint32Array> = Object.fromEntries(TEXT.map((t) => [t, new Uint32Array(rows.length)])) as Record<Text, Uint32Array>;
  for (const t of TEXT) {
    const m = new Map<string, number>(), list = lists[t];
    rows.forEach((r, i) => { const v = String(r[t] ?? ''); let k = m.get(v); if (k === undefined) { k = list.push(v) - 1; m.set(v, k); } ids[t][i] = k; });
  }
  writeJson(w, { source: rows[0]?.source ?? LINES_SOURCE, lists, cols: NUM });
  for (const t of TEXT) writeColumn(w, ids[t]);
  for (const c of NUM) writeColumn(w, rows.map((r) => (c === 'post' ? (r.season_type === 'POST' ? 1 : 0) : Number((r as Record<string, unknown>)[c] ?? 0))));
  return w.done();
}

export function unpackLines(b: Uint8Array): { kind: 'weeks'; rows: PlayerWeek[] } | { kind: 'seasons'; rows: PlayerSeason[] } {
  const r = new ByteReader(b);
  const v = r.byte();
  if (v !== 1 && v !== 2 && v !== LINES_FORMAT) throw new Error(`warehouse: lines format ${v} unknown`);
  const kind = r.byte() === 0 ? 'weeks' : 'seasons', n = r.uvarint();
  const head = readJson<{ source: string; lists: Record<Text, string[]>; cols?: string[] }>(r);
  const cols = v === 1 ? NUM_V1 : (head.cols ?? NUM), texts: readonly Text[] = v < LINES_FORMAT ? TEXT_V2 : TEXT;
  const text = {} as Record<Text, Int32Array>, num: Record<string, Int32Array> = {};
  for (const t of texts) { text[t] = new Int32Array(n); readColumn(r, text[t]); }
  for (const c of cols) { num[c] = new Int32Array(n); readColumn(r, num[c]); }
  const rows = Array.from({ length: n }, (_, i) => {
    const o: Record<string, unknown> = { source: head.source };
    for (const t of texts) o[t] = head.lists[t][text[t][i]!];
    o['listed_position'] ??= o['position'];
    for (const c of STAT_COLUMNS) o[c] = 0;
    for (const c of cols) if (c !== 'post') o[c] = num[c]![i];
    o['season_type'] = num['post']?.[i] ? 'POST' : 'REG';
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
export const unmappedStats = (): StatKey[] => STAT_KEYS.filter((k) => !STAT_FIELDS.some((f) => f.from === k) && !(k in KICK_COLUMNS));
