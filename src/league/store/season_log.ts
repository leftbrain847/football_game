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
import { deepMerge, DEFAULT_GAME_CONFIG, SERIES_OUTCOMES, type DeepPartial, type GameConfig } from '../../../engine/src';
import { DEFAULT_DEFENSE_EVO } from '../adapt/defense_evo_config';
import { DEFAULT_INGAME_CONFIG } from '../adapt/ingame';
import { DEFAULT_LATE_CONFIG } from '../adapt/late';
import { DEFAULT_LINE_CHECK_CONFIG } from '../adapt/line';
import { DEFAULT_ONE_EP } from '../adapt/ep_table';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../usage/config';
import { DEFAULT_COACHING_CONFIG } from '../mind/coaching';
import { DEFAULT_MENTOR_CONFIG } from '../mind/mentor';
import { DEFAULT_STAY_CONFIG } from '../mind/stay';
import { DEFAULT_WORD_CONFIG } from '../mind/word';
import { DEFAULT_FREAK_CLASS_CONFIG } from '../../franchise/outliers';
import { DEFAULT_CONDITIONS_CONFIG, DEFAULT_KICKING_CONFIG, type GameSimConfig, type LeagueSimConfig } from '../config';
import { COL, isKickRow, packWarehouse, PLAY_KINDS, PLAY_LOG, PROGRAM_ORIGINS, SLOTS, unpackWarehouse, type PackedWarehouse, type Warehouse } from '../playlog';
import { pendingJobs, startYear, stepYear, yearLog } from '../runner';
import type { LeagueWorld } from '../world';
import { asPlayed, partsNow } from '../learning/as_played';
import type { LearningConfig } from '../learning/config';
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
  /**
   * The engine's own defaults the season was played under, for the ones a league config does not carry (also `contact`, `moveEv`, `bodies`, since 2026-12-28): `duAi`,
   * engine-run defenders playing the ball (`next.du.ai.enabled`, off as shipped; written so its own switch-on finds every
   * snapshot saying how it stood). Absent (a snapshot taken before 2026-12-27): off. See `configOfSnapshot`.
   */
  engineDefaults?: { duAi: boolean; contact?: boolean; moveEv?: boolean; bodies?: boolean; legalBlocks?: boolean; ownMoves?: boolean; overtimeTry?: boolean; noLateKick?: boolean; lastBall?: boolean };
  /** The new learning's parts the season was played by, every one said (../learning/as_played.ts). Absent: classic, or taken before this was kept. Read by `worldOfSnapshot`. */
  learning?: LearningConfig;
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

/**
 * A game config with every league switch written out (never left to the default), as a snapshot keeps it: the in-game
 * read, the check at the line, the end of a half, the conditions, the kicking and the one expected-points table (one worth beside it, in `snapshotOf`). See `configOfSnapshot`.
 */
function saidGame(g: GameSimConfig): GameSimConfig {
  const lc = g.lineCheck ?? DEFAULT_LINE_CHECK_CONFIG, late = g.late ?? DEFAULT_LATE_CONFIG, one = g.oneEp ?? DEFAULT_ONE_EP;
  return {
    ...g,
    ingame: { ...(g.ingame ?? DEFAULT_INGAME_CONFIG) },
    lineCheck: { ...lc, from: [...lc.from], to: [...lc.to] },
    late: { ...late, playFirst: { ...late.playFirst }, ...(late.clockPlays ? { clockPlays: { ...late.clockPlays } } : {}) },
    conditions: { ...(g.conditions ?? DEFAULT_CONDITIONS_CONFIG) },
    kicking: { ...(g.kicking ?? DEFAULT_KICKING_CONFIG) },
    oneEp: { ...one, bootstrap: { ...one.bootstrap }, fit: { ...one.fit } },
    // Defenses that evolve are written only when on, so a snapshot without them was played with them off.
    ...((g.defenseEvo ?? DEFAULT_DEFENSE_EVO).enabled ? { defenseEvo: { ...(g.defenseEvo ?? DEFAULT_DEFENSE_EVO) } } : {}),
  };
}

/** The world as a season begins (before `startYear`), with the settings it will be played under. */
export function snapshotOf(world: LeagueWorld, config: LeagueSimConfig, userTeamId: TeamId | null = null): SeasonSnapshot {
  const keep = Math.max(0, config.history.tapeSeasons), learning = partsNow(world.franchise);
  return {
    kind: 'season-snapshot', v: 2, season: world.franchise.clock.year, engineVersion: PLAY_LOG.engineVersion, userTeamId,
    world: { ...world, history: keep ? world.history.slice(-keep) : [], hall: [] },
    // Every league switch that plays a part in the football is always written out (never left to the default; `kickStats` isn't one, docs/decisions/kicking_stats.md), and the engine default a config does not carry: see `configOfSnapshot`.
    config: { ...config, game: saidGame(config.game), oneWorth: { ...(config.oneWorth ?? DEFAULT_USAGE_CONFIG.oneWorth) }, ...((config.stay ?? DEFAULT_STAY_CONFIG).enabled ? { stay: { ...(config.stay ?? DEFAULT_STAY_CONFIG) } } : {}), ...((config.word ?? DEFAULT_WORD_CONFIG).enabled ? { word: { ...(config.word ?? DEFAULT_WORD_CONFIG) } } : {}), ...((config.mentor ?? DEFAULT_MENTOR_CONFIG).enabled ? { mentor: { ...(config.mentor ?? DEFAULT_MENTOR_CONFIG) } } : {}), ...((config.coaching ?? DEFAULT_COACHING_CONFIG).enabled ? { coaching: { ...(config.coaching ?? DEFAULT_COACHING_CONFIG) } } : {}), ...((config.freaks ?? DEFAULT_FREAK_CLASS_CONFIG).enabled ? { freaks: { ...(config.freaks ?? DEFAULT_FREAK_CLASS_CONFIG) } } : {}) },
    engineDefaults: engineDefaultsNow(), ...(learning ? { learning } : {}),
  };
}

/**
 * The world a snapshot's season is played again from: as it began, learning by the parts it did then (`configOfSnapshot` has the
 * rest of its settings). A file that goes on from it goes on by today's, as with every other switch.
 */
export const worldOfSnapshot = (snap: Pick<SeasonSnapshot, 'world' | 'learning'>): LeagueWorld => asPlayed(snap.world, snap.learning);

/** One worth as it shipped between its switch-on and the day snapshots began to state it (2026-12-27). */
const WINDOW_ONE_WORTH: UsageConfig['oneWorth'] = { enabled: true, maxDraftPoints: 7 };

/** The engine's own switches a league config does not carry, as shipped today. */
const engineDefaultsNow = () => ({
  duAi: DEFAULT_GAME_CONFIG.next.du.ai.enabled, contact: DEFAULT_GAME_CONFIG.moves.contact.enabled,
  moveEv: DEFAULT_GAME_CONFIG.moves.ai.ev.enabled, bodies: DEFAULT_GAME_CONFIG.run.bodies.enabled,
  legalBlocks: DEFAULT_GAME_CONFIG.next.ki.returns.block.noneInTheBack, ownMoves: DEFAULT_GAME_CONFIG.moves.ai.ev.record.enabled,
  overtimeTry: DEFAULT_GAME_CONFIG.clock.overtime.tryDecides, noLateKick: DEFAULT_GAME_CONFIG.clock.noKickAfterTime,
  lastBall: DEFAULT_GAME_CONFIG.specialTeams.fourthDown.overtimeLastBall,
});

/**
 * The settings a snapshot's season is played again under: its own, never today's defaults. A switch a snapshot does not
 * state was off when it was taken (absent meant off until the switch went on by default, and `snapshotOf` has written
 * every one of them out since): the in-game read (`game.ingame`, on by default since 2026-12-27), and, since the second
 * switch-on (2026-12-27, docs/decisions/switch_on_2.md), the check at the line (`game.lineCheck`), the end of a half
 * (`game.late`), the conditions (`game.conditions`) and the kicking (`game.kicking`, on by default since 2026-12-29). Engine-run defenders
 * playing the ball (`next.du.ai.enabled`) is an engine default, not a league setting: the snapshot says how it stood
 * (`engineDefaults.duAi`; absent: off), and where that is not today's default it is laid over the engine overrides
 * (unless they say themselves). A snapshot taken since is played under its config as it is. The same for the contact
 * physics, carriers moving by expected points and the real bodies (`contact`, `moveEv`, `bodies`: on by default since
 * the fourth switch-on, 2026-12-28, docs/decisions/switch_on_4.md; absent: off), and no block in the back on a kick
 * return (`legalBlocks`, on since 2026-12-29, docs/decisions/kick_returns.md; absent: off), and carriers learning from
 * their own moves (`ownMoves`, on since 2026-12-29, docs/decisions/carrier_own_moves.md; absent: off), and overtime
 * waiting for a try that can still tie or win it (`overtimeTry`, since 2026-12-30; absent: off), and no kickoff run
 * back once a half's or the game's time is gone (`noLateKick`, the same day; absent: off), and a computer team behind in
 * overtime keeping the ball (`lastBall`, the same day; absent: off).
 *
 * The one expected-points table (`game.oneEp`, on by default since the third switch-on the same day,
 * docs/decisions/switch_on_3.md) is a league setting like those four: a snapshot that does not state it is played
 * again with it off.
 *
 * One worth (`LeagueSimConfig.oneWorth`, on by default since the same day; it acts in the offseason, so it matters when
 * seasons are simmed on from a snapshot) is kept the same way: a snapshot that does not state it was taken with it off,
 * but for the few written between that switch-on and this field (they carry `engineDefaults` and no `oneWorth`), which
 * had it on as shipped then (`WINDOW_ONE_WORTH`).
 *
 * Not covered: the other usage switches (the height bins, the body measures, the bars: `DEFAULT_USAGE_CONFIG`) are not
 * in a league config; a season from before they went on is told apart only by its engine stamp (`checkEngine`).
 */
export function configOfSnapshot(snap: Pick<SeasonSnapshot, 'config' | 'engineDefaults'>): LeagueSimConfig {
  // Defenses that evolve (adapt/defense_evo.ts) are written only when on: a snapshot without them was played with them off.
  if (DEFAULT_DEFENSE_EVO.enabled && !snap.config.game.defenseEvo) return configOfSnapshot({ ...snap, config: { ...snap.config, game: { ...snap.config.game, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: false } } } });
  const g = snap.config.game, engine = g.engine as DeepPartial<GameConfig>;
  // A man's say when his deal ends, promises, teaching (mind/mentor.ts), the coaches' rise (mind/coaching.ts) and rare bodies in a draft class are written only when on, so a snapshot without them was played with them off.
  const wasOff = {
    ...(snap.config.stay || !DEFAULT_STAY_CONFIG.enabled ? {} : { stay: { ...DEFAULT_STAY_CONFIG, enabled: false } }),
    ...(snap.config.word || !DEFAULT_WORD_CONFIG.enabled ? {} : { word: { ...DEFAULT_WORD_CONFIG, enabled: false } }),
    ...(snap.config.mentor || !DEFAULT_MENTOR_CONFIG.enabled ? {} : { mentor: { ...DEFAULT_MENTOR_CONFIG, enabled: false } }),
    ...(snap.config.coaching || !DEFAULT_COACHING_CONFIG.enabled ? {} : { coaching: { ...DEFAULT_COACHING_CONFIG, enabled: false } }),
    ...(snap.config.freaks || !DEFAULT_FREAK_CLASS_CONFIG.enabled ? {} : { freaks: { ...DEFAULT_FREAK_CLASS_CONFIG, enabled: false } }),
  };
  const config: LeagueSimConfig = Object.keys(wasOff).length ? { ...snap.config, ...wasOff } : snap.config;
  // Each engine switch as it stood then, laid over where today's default differs and its overrides say nothing.
  const was = snap.engineDefaults, now = engineDefaultsNow(), said = {
    duAi: engine.next?.du?.ai?.enabled, contact: engine.moves?.contact?.enabled, moveEv: engine.moves?.ai?.ev?.enabled, bodies: engine.run?.bodies?.enabled,
    legalBlocks: engine.next?.ki?.returns?.block?.noneInTheBack, ownMoves: engine.moves?.ai?.ev?.record?.enabled,
    overtimeTry: engine.clock?.overtime?.tryDecides, noLateKick: engine.clock?.noKickAfterTime,
    lastBall: engine.specialTeams?.fourthDown?.overtimeLastBall,
  };
  const lay = (k: keyof typeof now): boolean => said[k] === undefined && (was?.[k] ?? false) !== now[k];
  const layer: DeepPartial<GameConfig> = {
    ...(lay('duAi') || lay('legalBlocks') ? { next: {
      ...(lay('duAi') ? { du: { ai: { enabled: was?.duAi ?? false } } } : {}), ...(lay('legalBlocks') ? { ki: { returns: { block: { noneInTheBack: was?.legalBlocks ?? false } } } } : {}),
    } } : {}),
    ...(lay('contact') || lay('moveEv') || lay('ownMoves') ? { moves: {
      ...(lay('contact') ? { contact: { enabled: was?.contact ?? false } } : {}),
      ...(lay('moveEv') || lay('ownMoves') ? { ai: { ev: { ...(lay('moveEv') ? { enabled: was?.moveEv ?? false } : {}), ...(lay('ownMoves') ? { record: { enabled: was?.ownMoves ?? false } } : {}) } } } : {}),
    } } : {}),
    ...(lay('overtimeTry') || lay('noLateKick') ? { clock: {
      ...(lay('overtimeTry') ? { overtime: { tryDecides: was?.overtimeTry ?? false } } : {}), ...(lay('noLateKick') ? { noKickAfterTime: was?.noLateKick ?? false } : {}),
    } } : {}),
    ...(lay('bodies') ? { run: { bodies: { enabled: was?.bodies ?? false } } } : {}),
    ...(lay('lastBall') ? { specialTeams: { fourthDown: { overtimeLastBall: was?.lastBall ?? false } } } : {}),
  };
  const sayEngine = Object.keys(layer).length > 0;
  if (g.ingame && g.lineCheck && g.late && g.conditions && g.kicking && g.oneEp && snap.config.oneWorth && !sayEngine) return config;
  const off = <T extends { enabled: boolean }>(d: T): T => ({ ...d, enabled: false });
  return {
    ...config,
    oneWorth: snap.config.oneWorth ?? (snap.engineDefaults ? { ...WINDOW_ONE_WORTH } : off(DEFAULT_USAGE_CONFIG.oneWorth)),
    game: {
      ...g,
      ingame: g.ingame ?? off(DEFAULT_INGAME_CONFIG),
      lineCheck: g.lineCheck ?? off(DEFAULT_LINE_CHECK_CONFIG),
      late: g.late ?? off(DEFAULT_LATE_CONFIG),
      conditions: g.conditions ?? off(DEFAULT_CONDITIONS_CONFIG),
      kicking: g.kicking ?? off(DEFAULT_KICKING_CONFIG),
      oneEp: g.oneEp ?? off(DEFAULT_ONE_EP),
      ...(sayEngine ? { engine: deepMerge(engine as GameConfig, layer) as DeepPartial<GameConfig> } : {}),
    },
  };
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
  let j = startYear(worldOfSnapshot(snap), configOfSnapshot(snap), { log: true });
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
  const kick = isKickRow(r);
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
