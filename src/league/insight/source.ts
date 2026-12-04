/**
 * Where the insight screens read from, whatever the league is: a simulated league (this game's) or a real one (an
 * NFL dataset mapped through the shared data contract). Views only read this interface, so the same trend, team,
 * player-season and compare views render either:
 *  - `rollups`: each season counted into small cubes (family, call, offense, defense, body, situation, run/pass),
 *    keys being whatever the source's plays are grouped by; `vocabulary` turns every key into words. First paint.
 *  - `index(season)`: a season's narrow per-play index, on demand (open questions, drill-downs).
 *  - `seasonLines`: per season, the standings side (champion, records, points a game, the rules in force).
 *  - `playerSeasons(season)`: the contract's player-season rows (nflverse names), when the source has them.
 *  - sim-only extras (`rows` for a snap's replay and film, `almanac` for the hall and the playbook lore) are optional;
 *    a view that needs one checks for it.
 * Pure: hosts back it (the plays store, a fixture file, an NFL dataset).
 */
import type { AlmanacSource } from '../almanac';
import type { SeasonSummary } from '../history';
import type { Warehouse } from '../playlog';
import { buildSeasonIndex, emptyDictionary, rollupOf, type Dictionary, type SeasonIndex, type SeasonRollup } from '../warehouse';
import { bodyLabel, callLabel, familyKind, familyLabel, programLabel, teamWords } from './labels';

/** Where a dataset's plays came from (the contract's `source` column). */
export type DataOrigin = 'sim' | 'real';
export type PlayKindWord = 'run' | 'pass' | 'kick' | 'other';

/** The words for a source's keys: a sim league names its concept families its way, a real dataset its own way. */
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
  /** The rules in force as overrides on the standard game ({} = standard; a real league: {} unless mapped). */
  rules: Record<string, unknown>;
}

/**
 * A player's season, named as nflverse's player-season stats name them (the shared contract's `player_season`).
 * Provisional until the contract lands: the fields here are the ones the views read; a source may leave any
 * counting stat out (read as 0).
 */
export interface PlayerSeasonRow {
  source: DataOrigin;
  season: number;
  player_id: string;
  player_name: string;
  position: string;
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
  /** Body, where known (lb, in). */
  weight?: number;
  height?: number;
}

export interface InsightSource {
  /** Stable id (a league's world key, a dataset's id) and a name for screens ("Your league", "NFL 1999–2024"). */
  id: string;
  label: string;
  origin: DataOrigin;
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
  /** Sim only: a season's full play rows (a snap's replay and film). */
  rows?(season: number): Promise<Warehouse | null>;
  /** Sim only: the league's history as the almanac reads it (hall, lore, leaders). */
  almanac?(): AlmanacSource | null;
}

// --- a simulated league ---------------------------------------------------------------------------------------------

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
  }));
}

/** A sim league's player seasons from its season leaders and careers are not kept per season yet: none (P backs this). */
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
    id: o.id ?? 'sim', label: o.label ?? 'Your league', origin: 'sim', vocabulary: simVocabulary(o.almanac),
    seasons: () => seasons,
    rollups: () => rollups,
    dictionary: () => dict,
    index: async (s) => bySeason.get(s)?.idx ?? null,
    seasonLines: () => lines,
    ...(o.playerSeasons ? { playerSeasons: o.playerSeasons } : {}),
    rows: async (s) => bySeason.get(s)?.wh ?? null,
    almanac: () => o.almanac,
  };
}

/**
 * A source from already-built parts: a host that stores rollups and indexes (the plays store), a fixture file, or a
 * real dataset mapped through the contract (origin 'real', its own vocabulary, no rows or almanac).
 */
export function partsSource(o: {
  id: string;
  label: string;
  origin: DataOrigin;
  vocabulary: Vocabulary;
  rollups: readonly SeasonRollup[];
  dictionary: Dictionary;
  seasonLines: readonly SeasonLine[];
  index?: (season: number) => Promise<SeasonIndex | null>;
  playerSeasons?: (season: number) => Promise<PlayerSeasonRow[] | null>;
  rows?: (season: number) => Promise<Warehouse | null>;
  almanac?: AlmanacSource | null;
}): InsightSource {
  const rollups = [...o.rollups].sort((a, b) => a.season - b.season), seasons = rollups.map((r) => r.season);
  const lines = [...o.seasonLines].sort((a, b) => a.season - b.season);
  return {
    id: o.id, label: o.label, origin: o.origin, vocabulary: o.vocabulary,
    seasons: () => seasons,
    rollups: () => rollups,
    dictionary: () => o.dictionary,
    index: o.index ?? (async () => null),
    seasonLines: () => lines,
    ...(o.playerSeasons ? { playerSeasons: o.playerSeasons } : {}),
    ...(o.rows ? { rows: o.rows } : {}),
    ...(o.almanac !== undefined ? { almanac: () => o.almanac ?? null } : {}),
  };
}

/** Words for keys nobody defined (a real dataset's raw keys before its vocabulary is written). */
export const plainVocabulary: Vocabulary = {
  family: (k) => k, familyKind: (k) => (k.startsWith('run') ? 'run' : k.startsWith('pass') ? 'pass' : 'other'),
  call: (k) => k, program: (k) => k, team: (id) => ({ name: id, abbr: id }), body: (lb) => bodyLabel(lb),
};
