/**
 * A season's plays as the store keeps them, pure: the snapshot a season can be re-simmed from, the re-sim itself
 * (`regenerateSeason`: the same rows, byte for byte, as when it was first played), the export file (a season's rows
 * and snapshot in one JSON file) and a CSV of `fact_play` with every key decoded.
 *
 * Why this is enough to throw rows away: a season is a pure function of the world it began with and the sim
 * settings (src/league/runner.ts). Keep those (`SeasonSnapshot`, a few hundred KB gzipped) and the rows (a few MB)
 * can be made again at any time. A replay or re-sim is exact only under the engine that played it: the snapshot
 * carries `PLAY_LOG.engineVersion` and a re-sim under another engine is refused.
 */
import { SERIES_OUTCOMES } from '../../../engine/src';
import { DEFAULT_INGAME_CONFIG } from '../adapt/ingame';
import type { LeagueSimConfig } from '../config';
import { COL, KICK_KIND, packWarehouse, PLAY_KINDS, PLAY_LOG, PROGRAM_ORIGINS, SLOTS, unpackWarehouse, type PackedWarehouse, type Warehouse } from '../playlog';
import { pendingJobs, startYear, stepYear, yearLog } from '../runner';
import type { LeagueWorld } from '../world';
import type { TeamId } from '../../franchise/types';

/**
 * Everything a season needs to be played again exactly, and to start a new file from: the league world as the season
 * began (the whole franchise, careers, staffs, rules), minus what only grows with the league's age and can be cut from
 * any later save to the same point (`rewind.ts`): the hall (entries by their last season) and the history older than
 * the seasons that keep their full film (`history.tapeSeasons`, film.ts; those few stay in the snapshot, full).
 * v1 (the first plays store) kept only what the season's games read: it regenerates rows but can't start a file.
 */
export interface SeasonSnapshot {
  kind: 'season-snapshot';
  v: 1 | 2;
  /** The league year this world is about to play. */
  season: number;
  engineVersion: string;
  /** v2: the world as the season began (`history`: only its newest, full-film seasons; `hall`: empty). */
  world: LeagueWorld;
  config: LeagueSimConfig;
  /** v2: the user's team in the file it was taken from. */
  userTeamId?: TeamId | null;
}

/** When a season's snapshot is taken. */
export interface SnapshotPolicy {
  /** A snapshot every this many seasons (1: every season, so any season or week can start a new file at once). */
  snapshotEvery: number;
}

/**
 * Every season by default (J: rewind to any point). A v2 snapshot is a few hundred KB gzipped; with a larger
 * `snapshotEvery`, a season between snapshots is reached by re-simming whole years from the one before (exact,
 * but minutes per year).
 */
export const DEFAULT_SNAPSHOT_POLICY: SnapshotPolicy = { snapshotEvery: 1 };

/**
 * Take this season's snapshot? Every `snapshotEvery` seasons, and always the first season of a sim run: between runs
 * the player may have changed the league (rules, trades, depth, pins), which a re-sim from an older snapshot can't know.
 */
export const wantsSnapshot = (season: number, firstOfRun: boolean, lastSnapshot: number | null, p: SnapshotPolicy = DEFAULT_SNAPSHOT_POLICY): boolean =>
  firstOfRun || lastSnapshot === null || season - lastSnapshot >= Math.max(1, p.snapshotEvery);

/** The world as a season begins (before `startYear`), with the settings it will be played under. */
export function snapshotOf(world: LeagueWorld, config: LeagueSimConfig, userTeamId: TeamId | null = null): SeasonSnapshot {
  const keep = Math.max(0, config.history.tapeSeasons);
  return {
    kind: 'season-snapshot', v: 2, season: world.franchise.clock.year, engineVersion: PLAY_LOG.engineVersion, userTeamId,
    world: { ...world, history: keep ? world.history.slice(-keep) : [], hall: [] },
    // The in-game read's settings are always written out (never left to the default): see `configOfSnapshot`.
    config: { ...config, game: { ...config.game, ingame: { ...(config.game.ingame ?? DEFAULT_INGAME_CONFIG) } } },
  };
}

/**
 * The settings a snapshot's season is played again under. A snapshot that does not say whether its games read the game
 * in front of them (`game.ingame` absent) was taken before the read was on by default (2026-12-27), when absent meant
 * off: it is played again with the read OFF, never under today's default. `snapshotOf` always writes the field, so a
 * snapshot taken since says what it was played under.
 */
export function configOfSnapshot(snap: Pick<SeasonSnapshot, 'config'>): LeagueSimConfig {
  return snap.config.game.ingame ? snap.config : { ...snap.config, game: { ...snap.config.game, ingame: { ...DEFAULT_INGAME_CONFIG, enabled: false } } };
}

/** A snapshot is replayed only under the engine that played it (`PLAY_LOG.engineVersion`). */
export function checkEngine(snap: Pick<SeasonSnapshot, 'engineVersion' | 'season'>, o: { allowOtherEngine?: boolean } = {}): void {
  if (snap.engineVersion !== PLAY_LOG.engineVersion && !o.allowOtherEngine) throw new Error(`season ${snap.season} was played under engine ${snap.engineVersion}; this is ${PLAY_LOG.engineVersion}`);
}

/**
 * Play a season again from its snapshot, logging every game, and return its rows packed (what the store kept when it
 * was first played). Only the games: the offseason isn't needed for the rows. Refused under another engine.
 */
export function regenerateSeason(snap: SeasonSnapshot, o: { allowOtherEngine?: boolean } = {}): PackedWarehouse {
  checkEngine(snap, o);
  let j = startYear(snap.world, configOfSnapshot(snap), { log: true });
  while (pendingJobs(j).length) j = stepYear(j);
  return packWarehouse(yearLog(j)!);
}

// --- export / import --------------------------------------------------------------------------------------------

/** One season in a file: its rows (if the device still had them) and its snapshot. */
export interface SeasonExport {
  kind: 'football-game-plays';
  v: 1;
  world: string;
  season: number;
  engineVersion: string;
  rows: PackedWarehouse | null;
  snapshot: SeasonSnapshot | null;
}

export const EXPORT_FORMAT = { kind: 'football-game-plays', v: 1, extension: '.plays.json', mime: 'application/json' } as const;

export const seasonExport = (world: string, season: number, rows: PackedWarehouse | null, snapshot: SeasonSnapshot | null): SeasonExport =>
  ({ kind: EXPORT_FORMAT.kind, v: EXPORT_FORMAT.v, world, season, engineVersion: snapshot?.engineVersion ?? rows?.dims.games[0]?.engineVersion ?? PLAY_LOG.engineVersion, rows, snapshot });

export const exportName = (e: Pick<SeasonExport, 'world' | 'season'>): string => `${e.world}-season-${e.season}${EXPORT_FORMAT.extension}`;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every key in a play row points at a dimension row that exists (imports check every row with it). */
export function wellKeyed(wh: Warehouse, r: readonly number[]): boolean {
  const ok = (col: keyof typeof COL, n: number, none = false): boolean => { const k = r[COL[col]]!; return Number.isInteger(k) && (k < n && k >= 0 || (none && k === -1)); };
  // A kick row has no program, family, context, call or units (-1).
  const kick = r[COL.kind]! >= KICK_KIND;
  return r.length === Object.keys(COL).length && ok('game', wh.games.length) && ok('program', wh.programs.length, kick) && ok('family', wh.families.length, kick)
    && ok('ctx', wh.contexts.length, kick) && ok('call', wh.calls.length, kick) && ok('layer', wh.layers.length, true) && ok('unitO', wh.units.length, kick) && ok('unitD', wh.units.length, kick);
}

/** Read an export file's parsed JSON: the season, or why it isn't one. Rows are checked by unpacking them. */
export function readSeasonExport(v: unknown): { ok: true; value: SeasonExport } | { ok: false; error: string } {
  if (!isObj(v) || v['kind'] !== EXPORT_FORMAT.kind) return { ok: false, error: 'Not a plays file.' };
  if (v['v'] !== EXPORT_FORMAT.v) return { ok: false, error: `Plays file version ${String(v['v'])} isn't one this game reads.` };
  if (typeof v['world'] !== 'string' || !/^[\w.-]{1,64}$/.test(v['world'])) return { ok: false, error: 'The file names no league.' };
  if (typeof v['season'] !== 'number' || !Number.isInteger(v['season']) || v['season'] < 0) return { ok: false, error: 'The file names no season.' };
  const rows = v['rows'], snap = v['snapshot'];
  if (rows === null && snap === null) return { ok: false, error: 'The file has no plays and no snapshot.' };
  if (rows !== null) {
    if (!isObj(rows) || !isObj(rows['rows']) || typeof rows['plays'] !== 'string') return { ok: false, error: 'The plays in the file are damaged.' };
    try {
      const wh = unpackWarehouse(rows as unknown as PackedWarehouse);
      if (wh.plays.length !== (rows['rows'] as { plays: number }).plays) throw new Error('count');
      if (!wh.plays.every((r) => r.every(Number.isFinite) && wellKeyed(wh, r))) throw new Error('keys');
    } catch { return { ok: false, error: 'The plays in the file are damaged.' }; }
  }
  if (snap !== null && (!isObj(snap) || snap['kind'] !== 'season-snapshot' || (snap['v'] !== 1 && snap['v'] !== 2) || snap['season'] !== v['season'] || !isObj(snap['world']) || !isObj(snap['config']))) return { ok: false, error: 'The snapshot in the file is damaged.' };
  return { ok: true, value: v as unknown as SeasonExport };
}

// --- CSV --------------------------------------------------------------------------------------------------------

/** The CSV's columns: one row per play, every key decoded to what it names. */
export const CSV_COLUMNS = [
  'season', 'week', 'home', 'away', 'n', 'kind', 'quarter', 'clock_s', 'offense', 'defense', 'score_off', 'score_def',
  'down', 'distance', 'yards_to_goal', 'program', 'origin', 'family', 'mastery', 'familiarity', 'call', 'outcome',
  'yards', 'epa', 'carrier', 'ticks', 'live_inputs', 'seed',
] as const;

const cell = (v: string | number): string => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** `fact_play` as CSV text (a header, then one line per play). */
export function playsCsv(wh: Warehouse): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const r of wh.plays) {
    const c = (id: keyof typeof COL): number => r[COL[id]]!;
    const g = wh.games[c('game')]!, off = c('offense') === 0 ? g.home : g.away, def = c('offense') === 0 ? g.away : g.home;
    const prog = wh.programs[c('program')], ctx = wh.contexts[c('ctx')] ?? [-1, -1];
    const kind: string = (PLAY_KINDS as readonly string[])[c('kind')] ?? String(c('kind'));
    const outcome = kind === 'twoPoint' ? (c('outcome') === 2 ? 'good' : 'no good') : (SERIES_OUTCOMES[c('outcome')] ?? String(c('outcome')));
    const carrier = c('carrier') >= 0 ? (SLOTS[c('carrier')] ?? '') : '';
    lines.push([
      g.season ?? '', g.week ?? '', g.home, g.away, c('n'), kind, c('quarter'), c('clock') / 10, off, def, c('scoreOff'), c('scoreDef'),
      c('down'), c('distance'), c('yardsToGoal'), prog ? (prog.kind === 'engine' ? prog.id : prog.program.id) : '',
      PROGRAM_ORIGINS[c('origin')] ?? '', wh.families[c('family')] ?? '', ctx[0], ctx[1], wh.calls[c('call')] ?? '', outcome,
      c('yards') / 100, c('epa') / 100, carrier, c('ticks'), c('inputs'), c('seed'),
    ].map(cell).join(','));
  }
  return lines.join('\n') + '\n';
}
