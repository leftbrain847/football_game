/**
 * Where the insight screens read from: a simulated league (this game's leagues only; no real-world data). Views read
 * only this interface, never storage or the world's own types, so any league (the one on this device, a fixture, a
 * league imported from a file) renders in the same views:
 *  - `rollups`: each season counted into small cubes (family, call, offense, defense, body, situation, run/pass);
 *    `vocabulary` turns every key into words. First paint.
 *  - `index(season)`: a season's narrow per-play index, on demand (open questions, drill-downs).
 *  - `seasonLines`: per season, the standings side (champion, records, points a game, the rules in force).
 *  - `playerSeasons(season)`: player-season rows, named as nflverse names them so the game's exports read in common
 *    tools, when the host has them.
 *  - `rows` (a snap's replay and film) and `almanac` (the hall, the playbook lore) are optional; a view that needs one
 *    checks for it.
 * Pure: hosts back it (the plays store, a fixture file).
 */
import type { SpeedStamp } from '../adapt/speed';
import type { LearningStamp } from '../learning/stamp';
import type { AlmanacSource } from '../almanac';
import type { SeasonSummary } from '../history';
import type { Warehouse } from '../playlog';
import type { PlayKey, RecallProgress, RecalledPlay } from '../store/recall';
import { buildSeasonIndex, emptyDictionary, rollupOf, type Dictionary, type SeasonIndex, type SeasonRollup } from '../warehouse';
import { bodyLabel, callLabel, familyKind, familyLabel, programLabel, teamWords } from './labels';

export type PlayKindWord = 'run' | 'pass' | 'kick' | 'other';

/** The words for a source's keys (families, calls, programs, teams, bodies). */
export interface Vocabulary {
  family(key: string): string;
  familyKind(key: string): PlayKindWord;
  call(key: string): string;
  program(key: string): string;
  team(id: string): { name: string; abbr: string };
  body(lb: number | null): string;
}

/** One season's standings side, in plain terms both kinds of league have. */
export interface SeasonLine {
  season: number;
  champion: string | null;
  runnerUp: string | null;
  /** Points per team per game. */
  pointsPerGame: number | null;
  /** Per team: wins, losses, ties, points for, points against. */
  records: Record<string, { w: number; l: number; t: number; pf: number; pa: number }>;
  /** The rules in force as overrides on the standard game ({} = standard). */
  rules: Record<string, unknown>;
  /** The speeds the league adapted at (../adapt/speed.ts), when any side was not at Normal. */
  speeds?: SpeedStamp[];
  /** What the league learned by (../learning/stamp.ts), when it wasn't Classic throughout. */
  learning?: LearningStamp[];
}

/**
 * A player's season in the game's league, its columns named as nflverse's player-season stats name them (so the
 * game's exports read in the same tools). The fields here are the ones the views read; any counting stat may be left
 * out (read as 0).
 */
export interface PlayerSeasonRow {
  season: number;
  player_id: string;
  player_name: string;
  /** The role he played most that season (src/league/production); `listed_position` his listed one (absent in older lines). */
  position: string;
  listed_position?: string;
  /** The team he ended the season with. */
  recent_team: string;
  games: number;
  completions?: number;
  attempts?: number;
  passing_yards?: number;
  passing_tds?: number;
  interceptions?: number;
  sacks?: number;
  carries?: number;
  rushing_yards?: number;
  rushing_tds?: number;
  targets?: number;
  receptions?: number;
  receiving_yards?: number;
  receiving_tds?: number;
  fantasy_points?: number;
  fantasy_points_ppr?: number;
  def_tackles?: number;
  def_sacks?: number;
  def_interceptions?: number;
  broken_tackles?: number;
  /** Carrier moves aimed at a man (tries, and won: a tackle broken by it); on defense, moves that beat him and he stopped. */
  jukes?: number;
  jukes_won?: number;
  spins?: number;
  spins_won?: number;
  stiff_arms?: number;
  stiff_arms_won?: number;
  trucks?: number;
  trucks_won?: number;
  hurdles?: number;
  hurdles_won?: number;
  def_beaten_by_move?: number;
  def_moves_stopped?: number;
  fg_made?: number;
  fg_att?: number;
  /** His age that season. */
  age?: number;
  /** Body, where known (lb, in). */
  weight?: number;
  height?: number;
}

/** What a season's rows name: its games (sky, score, week) and the plays run in it. */
export type SeasonNames = Pick<Warehouse, 'games' | 'programs'>;

export interface InsightSource {
  /** Stable id (a league's world key) and a name for screens ("Your league"). */
  id: string;
  label: string;
  vocabulary: Vocabulary;
  /** Seasons that have play-by-play (a rollup), ascending. */
  seasons(): number[];
  /** Every season's rollup, ascending (a few KB each: what first paint reads). */
  rollups(): readonly SeasonRollup[];
  /** The names behind every index's ids (one dictionary across seasons). */
  dictionary(): Dictionary;
  /** A season's index, loaded on demand (null: not available). */
  index(season: number): Promise<SeasonIndex | null>;
  /** Standings per season (every season the source knows, play-by-play or not), ascending. */
  seasonLines(): readonly SeasonLine[];
  /** A season's player rows (null: this source has none for it). */
  playerSeasons?(season: number): Promise<PlayerSeasonRow[] | null>;
  /** A season's full play rows (a snap's replay and film; absent when the host keeps none). */
  rows?(season: number): Promise<Warehouse | null>;
  /**
   * A season's games and plays without its snaps: read from the rows' own chunk and let go, so asking for many seasons
   * holds none of them (null: the rows are gone). Absent when the host keeps no rows.
   */
  names?(season: number): Promise<SeasonNames | null>;
  /**
   * Any snap again, exactly (store/recall.ts: kept plays, else rows, else a re-sim of its season from the snapshot),
   * with its grade when the store kept one. Absent when the host keeps no plays store.
   */
  recall?(key: PlayKey, onProgress?: (p: RecallProgress) => void): Promise<RecalledPlay>;
  /** The league's history as the almanac reads it (hall, lore, leaders). */
  almanac?(): AlmanacSource | null;
}

/** This game's words for its own keys (team names from the league as it is now). */
export const simVocabulary = (almanac: Pick<AlmanacSource, 'franchise' | 'adapt'> | null): Vocabulary => ({
  family: familyLabel,
  familyKind,
  call: callLabel,
  program: (k) => programLabel(k, almanac),
  team: (id) => teamWords(almanac, id),
  body: (lb) => bodyLabel(lb),
});

/** A sim league's history as season lines. */
export function seasonLinesOf(history: readonly SeasonSummary[]): SeasonLine[] {
  return [...history].sort((a, b) => a.year - b.year).map((h) => ({
    season: h.year, champion: h.champion, runnerUp: h.runnerUp, pointsPerGame: h.averages.points,
    records: Object.fromEntries(Object.entries(h.records).map(([t, r]) => [t, { w: r[0], l: r[1], t: r[2], pf: r[3], pa: r[4] }])),
    rules: h.rules as Record<string, unknown>,
    ...(h.speeds?.length ? { speeds: h.speeds } : {}),
    ...(h.learning?.length ? { learning: h.learning } : {}),
  }));
}

/** Player seasons aren't kept per season in the world yet: a host passes them in (the plays store's persistence). */
interface SimOptions { id?: string; label?: string; playerSeasons?: (season: number) => Promise<PlayerSeasonRow[] | null> }

/** An in-memory sim source from each season's play log (built once; indexes and rollups held). */
export function memorySource(o: { almanac: AlmanacSource | null; logs: readonly Warehouse[] } & SimOptions): InsightSource {
  const dict = emptyDictionary();
  const bySeason = new Map<number, { wh: Warehouse; idx: SeasonIndex; roll: SeasonRollup }>();
  const rulesOf = (season: number) => o.almanac?.history.find((h) => h.year === season)?.rules ?? {};
  for (const wh of o.logs) {
    const idx = buildSeasonIndex(wh, dict);
    bySeason.set(idx.season, { wh, idx, roll: rollupOf(idx, dict, { rules: rulesOf(idx.season) }) });
  }
  const seasons = [...bySeason.keys()].sort((a, b) => a - b);
  const rollups = seasons.map((s) => bySeason.get(s)!.roll), lines = seasonLinesOf(o.almanac?.history ?? []);
  return {
    id: o.id ?? 'league', label: o.label ?? 'Your league', vocabulary: simVocabulary(o.almanac),
    seasons: () => seasons,
    rollups: () => rollups,
    dictionary: () => dict,
    index: async (s) => bySeason.get(s)?.idx ?? null,
    seasonLines: () => lines,
    ...(o.playerSeasons ? { playerSeasons: o.playerSeasons } : {}),
    rows: async (s) => bySeason.get(s)?.wh ?? null,
    names: async (s) => bySeason.get(s)?.wh ?? null,
    almanac: () => o.almanac,
  };
}

/** A source from already-built parts: a host that stores rollups and indexes (the plays store), a fixture file. */
export function partsSource(o: {
  id: string;
  label: string;
  vocabulary: Vocabulary;
  rollups: readonly SeasonRollup[];
  dictionary: Dictionary;
  seasonLines: readonly SeasonLine[];
  index?: (season: number) => Promise<SeasonIndex | null>;
  playerSeasons?: (season: number) => Promise<PlayerSeasonRow[] | null>;
  rows?: (season: number) => Promise<Warehouse | null>;
  names?: (season: number) => Promise<SeasonNames | null>;
  recall?: (key: PlayKey, onProgress?: (p: RecallProgress) => void) => Promise<RecalledPlay>;
  almanac?: AlmanacSource | null;
}): InsightSource {
  const rollups = [...o.rollups].sort((a, b) => a.season - b.season), seasons = rollups.map((r) => r.season);
  const lines = [...o.seasonLines].sort((a, b) => a.season - b.season);
  return {
    id: o.id, label: o.label, vocabulary: o.vocabulary,
    seasons: () => seasons,
    rollups: () => rollups,
    dictionary: () => o.dictionary,
    index: o.index ?? (async () => null),
    seasonLines: () => lines,
    ...(o.playerSeasons ? { playerSeasons: o.playerSeasons } : {}),
    ...(o.rows ? { rows: o.rows } : {}),
    ...(o.names ? { names: o.names } : {}),
    ...(o.recall ? { recall: o.recall } : {}),
    ...(o.almanac !== undefined ? { almanac: () => o.almanac ?? null } : {}),
  };
}
