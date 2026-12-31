/**
 * The play log: a small warehouse (star schema) of every play, built to play any snap again exactly from its rows
 * alone, without video and without the franchise it came from. J: "you can see the first time an emergent behavior
 * occurred in year 83 that swept the league."
 *
 * - `fact_play` (`plays`): one row per play: scrimmage snaps, two-point tries and kicks (kickoffs, punts, field
 *   goals, extra points; `PLAY_KINDS`). A kick row has the series as the kick found it, its seed, the kicker and its
 *   own outcome columns (`KICK_FLAGS`, kickYds, returnYds); `recomputeKick` (./replay.ts) kicks it again. Every
 *   input the engine reads for that snap: the full situation, both seeds the snap drew from, the offense's program
 *   and the mastery it was run with, the defense's call and its familiarity with the play, any extra layer (a live
 *   play's controls and difficulty), and the 22 players on the field by engine slot (o0…o10, d0…d10): two keys into
 *   `dim_unit` (each side's 11 by slot, as `dim_player` keys; a unit repeats from snap to snap, so a row stays small). Then outcome columns for analysis without a re-sim, and the concept family and the program's
 *   origin so "the first snap of family X, and who ran it" is a scan of two columns.
 * - `fact_input` (`inputs`): one row per human input on a live play (tick, type, its numbers): the only part a seed
 *   can't reproduce. Simmed plays have none (their call and snap are implied).
 * - Dimensions: `dim_game` (seed, teams, the engine overrides it was played under, schema and engine version),
 *   `dim_player` (a player's ratings and body as they were: a new version only when they change), `dim_unit`,
 *   `dim_context` (mastery and familiarity, exact), `dim_program`
 *   (a program once, or an engine play id), `dim_call`, `dim_family`, `dim_layer` (extra layers as JSON), and
 *   `dim_string` (the input rows' ids).
 *
 * `replayPlay` (./replay.ts) rebuilds a snap from a warehouse alone. A play only replays exactly under the engine
 * that played it: `PLAY_LOG.engineVersion` is stamped on every game and must change whenever the engine's football
 * does (the golden fingerprint test checks it moves with its hashes). `packWarehouse` stores one compactly
 * (columnar, zigzag varints, deltas where a column moves slowly, float64 only where a value isn't an integer).
 * Pure: no DOM, no clock.
 */
import { MOVE_KINDS, SERIES_OUTCOMES, type Body, type Tendencies, type DeepPartial, type SimEvent, type GameConfig, type PlayerInput, type PlayState, type Ratings } from '../../engine/src';
import type { PlayProgram } from './adapt/program';
import type { FamiliarityConfig } from './adapt/staff';
import type { InGameConfig } from './adapt/ingame';
import type { LineCheckConfig } from './adapt/line';
import type { LateConfig } from './adapt/late';

export const PLAY_LOG = {
  /** This file's format. */
  /**
   * 4: ball-carrier moves (`fact_move`, and the `moves` count on `fact_play`). 5: `fact_move.after`. 6: a player's own
   * decision record on `dim_player` (`tendencies`: what the engine's AI decisions read, so a snap replays exactly).
   * 7: `fact_input.e` on `throw`/`throwAt` is the person's ball speed (`speedYdsPerS`). A reader refuses a pack or a
   * game newer than its own schema (it would replay those throws at the engine's speed); older ones read as before.
   * Unversioned (stays 7, J's call, UAT stage): `fact_input.t` on `callPlay`/`setRun` carries the carrier id (`carrierId`; absent = the
   * default carrier). A reader older than this change replays the default carrier; there is no version guard.
   * Unversioned too (left at 7, as the earlier unversioned additions were; J has not been asked): a `dim_program` program may carry `concept` (a new play,
   * adapt/program.ts). A reader older than that gene replays the snap as its plain run or pass; there is no version guard.
   * Unversioned too (left at 7): `fact_play.kind` `return` (2026-12-29). A reader older than it takes the row for a kick, says "Kickoff"
   * and offers no replay; nothing in the row is lost.
   */
  schema: 7,
  /**
   * The engine's football, as the golden fingerprint pins it (`test/league/fingerprint.test.ts` EXPECTED.plays and
   * .games, first 8 characters each; that test fails if they drift apart). A play replays exactly only under the
   * same value.
   */
  engineVersion: '6d8ad1d6-cbdf9114',
};

/**
 * What kind of play a row is. Kicks are not snaps: no program, call, units or inputs (those keys are -1). `return`: a
 * kick run back, played as a snap (it replays like one: units, layers, moves) but none from scrimmage: the box score, the
 * explorer's counts, grades and the staffs' film leave it out. Its program id says which kick (`RETURN_IDS`). Logs keep
 * these numbers: add at the end only.
 */
export const PLAY_KINDS = ['scrimmage', 'twoPoint', 'kickoff', 'punt', 'fieldGoal', 'extraPoint', 'return'] as const;
export type PlayKind = (typeof PLAY_KINDS)[number];
/** The first kick kind: rows from here up to `RETURN_KIND` are kicks. */
export const KICK_KIND = PLAY_KINDS.indexOf('kickoff');
export const RETURN_KIND = PLAY_KINDS.indexOf('return');
/** A kick: resolved, not played, so there is no snap to replay (`recomputeKick`). */
export const isKickRow = (r: readonly number[]): boolean => r[COL.kind]! >= KICK_KIND && r[COL.kind] !== RETURN_KIND;
/** The play ids a kick run back goes by (a snap of its own in the log, by which kick it was). */
export const RETURN_IDS = { punt: 'puntReturn', kickoff: 'kickReturn' } as const;
/** Which kick this row ran back, by its play id (a game logged before `RETURN_KIND` has it as a scrimmage row); null: it is no return. A return replays like a snap, and is none from scrimmage. */
export function returnIdOf(wh: Pick<Warehouse, 'programs'>, r: readonly number[]): (typeof RETURN_IDS)[keyof typeof RETURN_IDS] | null {
  const p = isKickRow(r) ? undefined : wh.programs[r[COL.program]!];
  return p?.kind === 'engine' && (p.id === RETURN_IDS.punt || p.id === RETURN_IDS.kickoff) ? p.id : null;
}

/** A kick row's `outcome`: these bits, set from the engine's `KickResult`. */
export const KICK_FLAGS = { good: 1, blocked: 2, touchback: 4, returnTd: 8 } as const;
export const kickFlags = (k: { good: boolean; blocked: boolean; touchback: boolean; returnTd: boolean }): number =>
  (k.good ? KICK_FLAGS.good : 0) | (k.blocked ? KICK_FLAGS.blocked : 0) | (k.touchback ? KICK_FLAGS.touchback : 0) | (k.returnTd ? KICK_FLAGS.returnTd : 0);

/** Where an offensive program came from (BookEntry.origin); `engine` = the engine's own playbook (standard league); `user` = the play designer. */
export const PROGRAM_ORIGINS = ['engine', 'base', 'invented', 'copied', 'user'] as const;

/** The engine slots, in the order of the 22 player columns. */
export const SLOTS = ['o0', 'o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8', 'o9', 'o10', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10'] as const;

/**
 * `fact_play` columns, in order. `delta`: packed as the change from the row before (within a game). Values are
 * numbers; non-integers are packed as float64. -1 = none where a column is a key.
 */
export const PLAY_COLUMNS = [
  /** Key into `games`. */
  { id: 'game', delta: true },
  /** The game's play number (`n` in `playGame`). */
  { id: 'n', delta: true },
  /** Index into `PLAY_KINDS`. */
  { id: 'kind', delta: false },
  /** Quarter (5+ = overtime). */
  { id: 'quarter', delta: true },
  /** Tenths of a second left in the quarter at the snap (context: the snap itself doesn't read it). */
  { id: 'clock', delta: false },
  /** The offense: 0 home, 1 away. */
  { id: 'offense', delta: false },
  { id: 'scoreOff', delta: false },
  { id: 'scoreDef', delta: false },
  { id: 'down', delta: false },
  /** Yards to go for a first down. */
  { id: 'distance', delta: false },
  /** Yards from the line to the goal. */
  { id: 'yardsToGoal', delta: false },
  /** The ball's spot across the field (yards from the left sideline; absent = -1, the middle). */
  { id: 'spotX', delta: false },
  /** The snap's seed (`PlaySetup.seed`). */
  { id: 'seed', delta: false },
  /** The seed the program layer was compiled with (`compileProgram`); 0 for engine plays. */
  { id: 'layerSeed', delta: false },
  /** Key into `programs`. */
  { id: 'program', delta: false },
  /** Index into `PROGRAM_ORIGINS`: where this team's copy of the program came from. */
  { id: 'origin', delta: false },
  /** Key into `families`: the program's concept family (adapt/family.ts), or `engine:<id>`. */
  { id: 'family', delta: false },
  /** Key into `contexts`: the offense's mastery of the program and the defense's familiarity with it, exactly. */
  { id: 'ctx', delta: false },
  /** Key into `calls`. */
  { id: 'call', delta: false },
  /** Key into `layers`: extra engine layers after the call's (a live play's); -1 none. */
  { id: 'layer', delta: false },
  /** Key into `units`: the offense's 11 on the field by slot (o0…o10). */
  { id: 'unitO', delta: false },
  /** Key into `units`: the defense's 11 by slot (d0…d10). */
  { id: 'unitD', delta: false },
  /** Scrimmage: index into the engine's `SERIES_OUTCOMES`. Two-point: 2 (touchdown) good, 0 not. Kicks: `KICK_FLAGS`. */
  { id: 'outcome', delta: false },
  /** Yards gained, hundredths (context: the replay recomputes it exactly). */
  { id: 'yards', delta: false },
  /** Expected points added, hundredths (two-point tries: 0). */
  { id: 'epa', delta: false },
  /** The first ball carrier after the snap (handoff, catch, scramble): slot index 0–21, -1 none. */
  { id: 'carrier', delta: false },
  /** How long the play ran, in engine ticks. */
  { id: 'ticks', delta: false },
  /** Rows in `inputs` for this play (live plays); 0 = simmed (call at tick 0, snap at tick 1). */
  { id: 'inputs', delta: false },
  /** `stateCheck` of the snap's final state (a kick: `kickCheck`): a replay that doesn't match it isn't the play that happened. */
  { id: 'check', delta: false },
  /** Kicks: key into `players` for the kicker or punter (-1 none, neutral; kickoffs read no kicker). Snaps: -1. */
  { id: 'kicker', delta: false },
  /** Kicks: how far the ball was kicked (the engine's `distanceYds`), hundredths. Snaps: 0. */
  { id: 'kickYds', delta: false },
  /** Kicks: return yards, hundredths. Snaps: 0. */
  { id: 'returnYds', delta: false },
  /** Passes: the slot (0–21) the QB threw to, the intended receiver whether or not he caught it; -1 none (runs, sacks, throwaways, kicks). Schema 3. */
  { id: 'target', delta: false },
  // Tracking (schema 3; src/league/nfldata/tracking.ts `TRACK_COLUMNS`, same order): read off the snap's states as it
  // ran. Slots are 0–21 (-1 none); distances and yards hundredths. Kicks, tries and rows from before schema 3: NO_TRACK.
  /** Time to throw: the throw's ms after the snap (-1 no throw). */
  { id: 'tt', delta: false },
  /** The first defender within pressure range of the QB before the ball was out (or the sacker). */
  { id: 'pressBy', delta: false },
  /** A defender on the QB just after the throw (a hit). */
  { id: 'hitBy', delta: false },
  /** Air yards: where the throw was aimed, past the line of scrimmage. */
  { id: 'air', delta: false },
  /** Separation: the target to his nearest defender as the ball arrived (-1 no throw). */
  { id: 'sep', delta: false },
  /** That nearest defender: the man in coverage. */
  { id: 'covBy', delta: false },
  /** Pass defended: the interceptor, or the covering man on an incompletion he was close to. */
  { id: 'pdBy', delta: false },
  /** Forced fumble: the defender nearest the carrier as the ball came out. */
  { id: 'ffBy', delta: false },
  /** Yards before contact: from the handoff's line (or the catch point) to first contact (no contact: all his yards). */
  { id: 'ybc', delta: false },
  /** 1 if a defender made contact with the ball carrier. */
  { id: 'contact', delta: false },
  /** The first defender who missed a tackle on the carrier (broken tackle, missed dive). */
  { id: 'missBy', delta: false },
  { id: 'tklBy', delta: false },
  /** Rows in `moves` (`fact_move`) for this play: every ball-carrier move, a person's or the AI's (schema 4; 0 before). */
  { id: 'moves', delta: false },
] as const satisfies readonly { id: string; delta: boolean }[];

export type PlayColumn = (typeof PLAY_COLUMNS)[number]['id'];
/** Column id → its index in a row. */
/** Columns whose 'none' is -1 (a key or a slot), not 0. */
const MINUS_ONE = new Set<string>(['kicker', 'target', 'tt', 'pressBy', 'hitBy', 'sep', 'covBy', 'pdBy', 'ffBy', 'missBy', 'tklBy']);

export const COL = Object.fromEntries(PLAY_COLUMNS.map((c, i) => [c.id, i])) as Record<PlayColumn, number>;

/** `fact_move` outcomes (the engine's `MoveOutcome`): beat his man, held (stopped), whiffed (no man in his window), clear (a move with no man to beat: burst, protect, slide). */
export const MOVE_OUTCOMES = ['beat', 'held', 'whiff', 'clear'] as const;

/**
 * `fact_move` columns (schema 4): one row per ball-carrier move, in the order made. play (row index into `plays`),
 * ms (the play's clock when he made it), carrier and defender (slots 0–21 into the play's units; defender -1: no man),
 * move (`MOVE_KINDS`), outcome (`MOVE_OUTCOMES`), tackled (1: that defender made the tackle that ended the play on
 * that carrier), after (schema 5: hundredths of a yard the carrier gained from the move to the end of his carry, as
 * the snap's tracker saw it; `MOVE_AFTER_NONE` when nobody tracked it). Who and what: the units give the players, so
 * careers, teams and seasons all read from it.
 */
export const MOVE_COLUMNS = [
  { id: 'play', delta: true }, { id: 'ms', delta: true }, { id: 'carrier', delta: false }, { id: 'move', delta: false },
  { id: 'defender', delta: false }, { id: 'outcome', delta: false }, { id: 'tackled', delta: false }, { id: 'after', delta: false },
] as const satisfies readonly { id: string; delta: boolean }[];
export const MCOL = Object.fromEntries(MOVE_COLUMNS.map((c, i) => [c.id, i])) as Record<(typeof MOVE_COLUMNS)[number]['id'], number>;
type MoveEvent = Extract<SimEvent, { type: 'move' }>;
/** `fact_move.after` when the move's yards after weren't tracked (a live snap, a row from before schema 5). */
export const MOVE_AFTER_NONE = -1_000_000;

/** The engine's input types, as `fact_input.type` codes. */
export const INPUT_TYPES = ['tick', 'throw', 'throwAt', 'throwAway', 'scramble', 'steer', 'lateral', 'move', 'setRoute', 'setMotion', 'setQbSlide', 'callPlay', 'setRun', 'snap', 'controlDefender', 'defSteer', 'defAction', 'pace', 'qbMove', 'catchCall', 'lineCall', 'defMove', 'pumpFake'] as const satisfies readonly PlayerInput['type'][];

/**
 * `fact_input` columns: play (row index into `plays`), tick, type (`INPUT_TYPES`), x, y (steer and throw-at; x the share of a pace), s and
 * t (keys into `strings`: ids, moves, routes, styles; -1 null, -2 absent), e (a direction: -1/+1, 0 absent; on `throw` and
 * `throwAt`, the person's ball speed in yd/s, `speedYdsPerS`, 0 absent: rows from before it read 0, and the engine treats
 * a speed of 0 or less as none, so they replay as they played).
 */
export const INPUT_COLUMNS = [
  { id: 'play', delta: true }, { id: 'tick', delta: true }, { id: 'type', delta: false },
  { id: 'x', delta: false }, { id: 'y', delta: false }, { id: 's', delta: false }, { id: 't', delta: false }, { id: 'e', delta: false },
] as const satisfies readonly { id: string; delta: boolean }[];

export interface DimGame {
  seed: number;
  home: string;
  away: string;
  /** Season and week, when the host knows them (the season runner). */
  season?: number;
  week?: number;
  /** The engine overrides, applied in order on top of DEFAULT_GAME_CONFIG (the league's, then the game's). */
  engine: DeepPartial<GameConfig>[];
  /** The familiarity settings the defenses' layers were built with (adaptive leagues). */
  familiarity?: FamiliarityConfig;
  /**
   * The in-game read's settings (./adapt/ingame.ts), on a game some unit read in: with them, the game's seed and its
   * staffs, the game can be simulated again. Absent: nothing read (the switch off, or a league with no staffs).
   * Absent never means "the default": every game that read has it, and a log written before the read was on by default
   * (2026-12-27) has none, so a game simulated again from its row runs with the read OFF when this is absent
   * (`ingameOfRow`, ./adapt/ingame.ts; a season from its snapshot: `configOfSnapshot`, ./store/season_log.ts).
   */
  ingame?: InGameConfig;
  /**
   * The check at the line's settings and the end of a half's (./adapt/line.ts, ./adapt/late.ts), on a game played with
   * each on: with them the game can be simulated again. Absent: off.
   */
  lineCheck?: LineCheckConfig;
  late?: LateConfig;
  /**
   * The checks at the line, in order: `[n, the play first called, the look shown]` (`n`: the snap's row; the row's own
   * program is the play it checked to; the look is `<men in the box>-<men deep>`, ./adapt/line.ts `shownLook`). Absent: none.
   */
  checks?: [n: number, from: string, look: string][];
  schema: number;
  engineVersion: string;
  /** The game's sky when the league's own loop played the conditions (match.ts): sky, strength 0–1, wind in the home team's frame. Absent: none was. */
  sky?: { sky: string; strength: number; towardDeg: number };
  /** The final score, [home, away], written when the game ends (games logged before it have none). */
  final?: [number, number];
}

/**
 * A player as he was on the field: the ratings at the slot he filled, his body, and (schema 6) his own record of his AI
 * decisions as that game began (engine `Tendencies`; a new version each time it changes, at most once a week).
 */
export interface DimPlayer { id: string; ratings: Ratings; body?: Body; tendencies?: Tendencies }

export type DimProgram = { kind: 'engine'; id: string } | { kind: 'program'; program: PlayProgram; inventor: string | null };

/** A play's offense context: [mastery (0–1, -1 engine play), familiarity (0–1; -1 no layer, standard league; -2 an empty layer, familiarity off)]. */
export type PlayContext = [number, number];

export interface Warehouse {
  games: DimGame[];
  players: DimPlayer[];
  /** One side's 11 on the field, by slot: keys into `players` (-1 = nobody in that slot). */
  units: number[][];
  contexts: PlayContext[];
  programs: DimProgram[];
  calls: string[];
  families: string[];
  layers: string[];
  strings: string[];
  /** fact_play */
  plays: number[][];
  /** fact_input */
  inputs: number[][];
  /** fact_move (schema 4; none in older logs) */
  moves: number[][];
}

export const emptyWarehouse = (): Warehouse => ({ games: [], players: [], units: [], contexts: [], programs: [], calls: [], families: [], layers: [], strings: [], plays: [], inputs: [], moves: [] });

export const callKeyOf = (c: { packageId: string; coverage: string; blitzers: number }): string => `${c.packageId}|${c.coverage}|${c.blitzers}`;
export function callOfKey(k: string): { packageId: string; coverage: string; blitzers: number } {
  const [packageId = '', coverage = '', b = '0'] = k.split('|');
  return { packageId, coverage, blitzers: Number(b) };
}

/** The outcome column for a scrimmage snap's series outcome. */
export const outcomeCode = (o: string): number => Math.max(0, (SERIES_OUTCOMES as readonly string[]).indexOf(o));
export const outcomeOf = (code: number): string => SERIES_OUTCOMES[code] ?? 'continue';

const chk = new Float64Array(6), chkBits = new Uint32Array(chk.buffer);
/**
 * A 32-bit check of a play's final state: every player's position, velocity and facing, the ball, the RNG, the tick
 * and the phase. Stored per row, so a replay can prove it is the same play (and engine drift shows up as a mismatch).
 */
export function stateCheck(s: PlayState): number {
  let h = 0x811c9dc5;
  const word = (w: number): void => { h = Math.imul(h ^ w, 0x01000193); h ^= h >>> 13; };
  for (const d of s.disks) {
    chk[0] = d.pos.x; chk[1] = d.pos.y; chk[2] = d.vel.x; chk[3] = d.vel.y; chk[4] = d.facing; chk[5] = 0;
    for (let i = 0; i < 12; i++) word(chkBits[i]!);
  }
  chk[0] = s.tick; chk[1] = s.timeMs; chk[2] = s.rng;
  for (let i = 0; i < 6; i++) word(chkBits[i]!);
  for (const t of [s.phase, JSON.stringify(s.ball), s.result?.outcome ?? '']) for (let i = 0; i < t.length; i++) word(t.charCodeAt(i));
  return h >>> 0;
}

/**
 * A 32-bit check of a kick: what it did and the series it left (score, and the drive: who has the ball, where, which
 * down). Stored on kick rows; `recomputeKick` must give the same value.
 */
export function kickCheck(kick: object, after: { score: readonly number[]; drive: { offense: number; down: number; distance: number; yardsToGoal: number; spotX: number } }): number {
  const d = after.drive, t = JSON.stringify([kick, after.score, [d.offense, d.down, d.distance, d.yardsToGoal, d.spotX]]);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); h ^= h >>> 13; }
  return h >>> 0;
}

/** The team that invented a program (`<team>.<n>` ids), or null (the standard book). */
export const inventorOf = (p: PlayProgram): string | null => (p.id.startsWith('base.') ? null : p.id.slice(0, Math.max(0, p.id.lastIndexOf('.'))) || null);

const playerKey = (p: DimPlayer): string => JSON.stringify([p.id, p.ratings, p.body ?? null, p.tendencies ?? null]);
const programKey = (p: DimProgram): string => (p.kind === 'engine' ? `e:${p.id}` : `p:${p.program.id}`);

/** Writes a warehouse: dimensions deduplicated on first use (players by content, so a changed player is a new version). */
export class LogWriter {
  readonly wh: Warehouse = emptyWarehouse();
  private keys = { units: new Map<string, number>(), contexts: new Map<string, number>(), players: new Map<string, number>(), programs: new Map<string, number>(), calls: new Map<string, number>(), families: new Map<string, number>(), layers: new Map<string, number>(), strings: new Map<string, number>() };
  /** Same player object (a lineup's), same key: skips the content key on every snap. */
  private byObject = new WeakMap<object, number>();

  game(g: DimGame): number { return this.wh.games.push(g) - 1; }
  player(p: DimPlayer, same?: object): number {
    const hit = same ? this.byObject.get(same) : undefined;
    if (hit !== undefined) return hit;
    const k = this.add(this.keys.players, this.wh.players, playerKey(p), p);
    if (same) this.byObject.set(same, k);
    return k;
  }
  unit(keys: number[]): number { return this.add(this.keys.units, this.wh.units, keys.join(','), keys); }
  context(c: PlayContext): number { return this.add(this.keys.contexts, this.wh.contexts, `${c[0]}|${c[1]}`, c); }
  program(p: DimProgram): number { return this.add(this.keys.programs, this.wh.programs, programKey(p), p); }
  call(key: string): number { return this.add(this.keys.calls, this.wh.calls, key, key); }
  family(key: string): number { return this.add(this.keys.families, this.wh.families, key, key); }
  layer(json: string): number { return this.add(this.keys.layers, this.wh.layers, json, json); }
  string(s: string | null | undefined): number { return s === undefined ? -2 : s === null ? -1 : this.add(this.keys.strings, this.wh.strings, s, s); }
  /** One fact_play row; missing columns are 0, except the kick ones on a snap (kicker -1). */
  play(r: Partial<Record<PlayColumn, number>>): number { return this.wh.plays.push(PLAY_COLUMNS.map((c) => r[c.id] ?? (MINUS_ONE.has(c.id) ? -1 : 0))) - 1; }
  /**
   * A play's ball-carrier moves (its `move` events) as `fact_move` rows, and their count on the play's row.
   * `slotOf`: an engine id → its slot (-1 none). `after`: each move's yards after in hundredths, in event order (the
   * tracker's `moveAfter`); absent, `MOVE_AFTER_NONE`.
   */
  carrierMoves(play: number, events: readonly SimEvent[], slotOf: (id: string) => number, after?: readonly number[]): void {
    const tackle = events.find((e) => e.type === 'tackle');
    let n = 0;
    for (const e of events) {
      if (e.type !== 'move') continue;
      const m = e as MoveEvent, by = m.defenderId ? slotOf(m.defenderId) : -1;
      const tackled = tackle?.type === 'tackle' && m.defenderId !== null && tackle.tacklerId === m.defenderId && tackle.carrierId === m.carrierId ? 1 : 0;
      this.wh.moves.push([play, m.timeMs, slotOf(m.carrierId), MOVE_KINDS.indexOf(m.move), by, MOVE_OUTCOMES.indexOf(m.outcome), tackled, after?.[n] ?? MOVE_AFTER_NONE]);
      n++;
    }
    const row = this.wh.plays[play];
    if (row) row[COL.moves] = n;
  }
  /** One human input of play `play` at `tick`. */
  input(play: number, tick: number, i: PlayerInput): void {
    const r = { x: 0, y: 0, s: -2, t: -2, e: 0 };
    switch (i.type) {
      case 'throw': r.s = this.string(i.receiverId); r.t = this.string(i.style); r.e = i.speedYdsPerS ?? 0; break;
      case 'throwAt': r.x = i.x; r.y = i.y; r.t = this.string(i.style); r.e = i.speedYdsPerS ?? 0; break;
      case 'steer': case 'defSteer': case 'qbMove': case 'pumpFake': r.x = i.x; r.y = i.y; break;
      case 'lateral': r.s = this.string(i.receiverId); break;
      case 'move': r.s = this.string(i.move); r.e = i.dir ?? 0; break;
      case 'defMove': r.s = this.string(i.move); r.e = i.dir ?? 0; break;
      case 'pace': r.x = i.share; break;
      case 'catchCall': r.s = this.string(i.call); break;
      case 'setRoute': r.s = this.string(i.diskId); r.t = this.string(i.routeId); break;
      case 'setMotion': r.s = this.string(i.diskId); r.t = this.string(i.motionId); break;
      case 'setQbSlide': r.s = this.string(i.slideId); break;
      case 'callPlay': r.s = this.string(i.playId); if (i.carrierId !== undefined) r.t = this.string(i.carrierId); break;
      case 'setRun': r.s = this.string(i.runId); r.e = i.dir ?? 0; if (i.carrierId !== undefined) r.t = this.string(i.carrierId); break;
      case 'controlDefender': r.s = this.string(i.defenderId); break;
      case 'lineCall': r.s = this.string(i.call); r.t = this.string(i.id); r.e = i.dir; break;
      default: break;
    }
    this.wh.inputs.push([play, tick, INPUT_TYPES.indexOf(i.type), r.x, r.y, r.s, r.t, r.e]);
  }
  private add<T>(m: Map<string, number>, list: T[], key: string, v: T): number {
    let i = m.get(key);
    if (i === undefined) { i = list.push(v) - 1; m.set(key, i); }
    return i;
  }
}

/** An input row back as the engine's input. */
export function inputOf(wh: Pick<Warehouse, 'strings'>, row: readonly number[]): { tick: number; input: PlayerInput } {
  const [, tick = 0, code = 0, x = 0, y = 0, s = -2, t = -2, e = 0] = row;
  const str = (k: number): string | null | undefined => (k === -2 ? undefined : k === -1 ? null : wh.strings[k]!);
  const type = INPUT_TYPES[code]!;
  const opt = <K extends string, V>(k: K, v: V | undefined): Partial<Record<K, V>> => (v === undefined ? {} : ({ [k]: v } as Record<K, V>));
  const dir = e === 0 ? undefined : (e as -1 | 1);
  let input: PlayerInput;
  switch (type) {
    case 'throw': input = { type, receiverId: str(s)!, ...opt('style', str(t) as never), ...opt('speedYdsPerS', e === 0 ? undefined : e) }; break;
    case 'throwAt': input = { type, x, y, ...opt('style', str(t) as never), ...opt('speedYdsPerS', e === 0 ? undefined : e) }; break;
    case 'steer': case 'defSteer': case 'qbMove': case 'pumpFake': input = { type, x, y }; break;
    case 'lateral': input = { type, receiverId: str(s)! }; break;
    case 'move': input = { type, move: str(s) as never, ...opt('dir', dir) }; break;
    case 'defMove': input = { type, move: str(s) as never, ...opt('dir', dir) }; break;
    case 'pace': input = { type, share: x }; break;
    case 'catchCall': input = { type, call: str(s) as never }; break;
    case 'setRoute': input = { type, diskId: str(s)!, routeId: str(t) ?? null }; break;
    case 'setMotion': input = { type, diskId: str(s)!, motionId: str(t) ?? null }; break;
    case 'setQbSlide': input = { type, slideId: str(s) ?? null }; break;
    case 'callPlay': input = { type, playId: str(s)!, ...opt('carrierId', str(t) as never) }; break;
    case 'setRun': input = { type, runId: str(s) ?? null, ...opt('dir', dir), ...opt('carrierId', str(t) as never) }; break;
    case 'controlDefender': input = { type, defenderId: str(s) ?? null }; break;
    case 'lineCall': input = { type, call: str(s) as never, id: str(t) ?? null, dir: e as -1 | 0 | 1 }; break;
    default: input = { type } as PlayerInput;
  }
  return { tick, input };
}

/** One warehouse from many (a season's games): keys remapped, dimensions deduplicated across games. */
export function mergeWarehouses(parts: readonly Warehouse[]): Warehouse {
  const w = new LogWriter();
  for (const p of parts) {
    const g = p.games.map((x) => w.game(x));
    const pl = p.players.map((x) => w.player(x));
    const un = p.units.map((u) => w.unit(u.map((k) => (k >= 0 ? pl[k]! : -1))));
    const cx = p.contexts.map((c) => w.context(c));
    const pr = p.programs.map((x) => w.program(x));
    const ca = p.calls.map((x) => w.call(x)), fa = p.families.map((x) => w.family(x)), la = p.layers.map((x) => w.layer(x)), st = p.strings.map((x) => w.string(x));
    const base = w.wh.plays.length;
    for (const r of p.plays) {
      const o = [...r];
      // Keys move to the merged dimension; -1 (none: a kick's program, a snap's kicker…) stays.
      const map = (c: PlayColumn, to: readonly number[]): void => { if (r[COL[c]]! >= 0) o[COL[c]] = to[r[COL[c]]!]!; };
      map('game', g); map('program', pr); map('family', fa); map('call', ca); map('layer', la);
      map('unitO', un); map('unitD', un); map('ctx', cx); map('kicker', pl);
      w.wh.plays.push(o);
    }
    for (const r of p.inputs) {
      const o = [...r];
      o[0] = base + r[0]!;
      for (const c of [5, 6]) if (r[c]! >= 0) o[c] = st[r[c]!]!;
      w.wh.inputs.push(o);
    }
    for (const r of p.moves ?? []) { const o = [...r]; o[0] = base + r[0]!; w.wh.moves.push(o); }
  }
  return w.wh;
}

// --- packing -------------------------------------------------------------------------------------------------------

/** A warehouse as one storable value: dimensions as JSON, the two fact tables column by column, base64. */
export interface PackedWarehouse {
  /**
   * The pack format (`PLAY_LOG.schema` when packed): 2 since kick rows (three more fact_play columns). 6: a packed player
   * may carry his `tendencies`. 7: throw rows may carry a ball speed (`fact_input.e`); the bytes are laid out as in 6.
   */
  v: 2 | 3 | 4 | 5 | 6 | 7;
  /** v4: `fact_move` (v5: with `after`). */
  moves?: string;
  /**
   * The dimensions, but players as `[id, ratings in ratingKeys order, height, weight]` and (v6) his `tendencies` when he
   * has a record (or the object, if its keys differ).
   */
  dims: Omit<Warehouse, 'plays' | 'inputs' | 'moves' | 'players'> & { ratingKeys: string[]; players: (PackedPlayer | DimPlayer)[] };
  rows: { plays: number; inputs: number; moves?: number };
  plays: string;
  inputs: string;
}

type PackedPlayer = [string, number[], number, number] | [string, number[], number, number, Tendencies];

function packPlayers(ps: readonly DimPlayer[]): { ratingKeys: string[]; players: (PackedPlayer | DimPlayer)[] } {
  const ratingKeys = ps[0] ? Object.keys(ps[0].ratings) : [], sig = ratingKeys.join(',');
  return {
    ratingKeys,
    players: ps.map((p) => (Object.keys(p.ratings).join(',') === sig && (!p.body || Object.keys(p.body).join(',') === 'heightIn,weightLb')
      ? packed(p.id, ratingKeys.map((k) => (p.ratings as unknown as Record<string, number>)[k]!), p.body ? p.body.heightIn : -1, p.body ? p.body.weightLb : -1, p.tendencies) : p)),
  };
}

const packed = (id: string, vals: number[], h: number, w: number, t: Tendencies | undefined): PackedPlayer => (t ? [id, vals, h, w, t] : [id, vals, h, w]);

function unpackPlayers(keys: readonly string[], ps: readonly (PackedPlayer | DimPlayer)[]): DimPlayer[] {
  return ps.map((p) => {
    if (!Array.isArray(p)) return p;
    const [id, vals, h, w] = p, t = p[4];
    const ratings = Object.fromEntries(keys.map((k, i) => [k, vals[i]!])) as unknown as Ratings;
    return { id, ratings, ...(h >= 0 ? { body: { heightIn: h, weightLb: w } } : {}), ...(t ? { tendencies: t } : {}) };
  });
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toBase64(b: readonly number[]): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const x = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(x >> 18) & 63]! + B64[(x >> 12) & 63]! + (i + 1 < b.length ? B64[(x >> 6) & 63]! : '=') + (i + 2 < b.length ? B64[x & 63]! : '=');
  }
  return out;
}

function fromBase64(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (s[i + k] === '=' ? 0 : B64.indexOf(s[i + k]!)));
    const x = (v[0]! << 18) | (v[1]! << 12) | (v[2]! << 6) | v[3]!;
    out.push((x >> 16) & 255);
    if (s[i + 2] !== '=') out.push((x >> 8) & 255);
    if (s[i + 3] !== '=') out.push(x & 255);
  }
  return out;
}

const f64 = new Float64Array(1), f64b = new Uint8Array(f64.buffer);
const MAX_INT = 2 ** 50;

function putUvarint(out: number[], z: number): void {
  while (z >= 128) { out.push((z % 128) | 128); z = Math.floor(z / 128); }
  out.push(z);
}
function getUvarint(b: readonly number[], at: { i: number }): number {
  let z = 0, mul = 1, x: number;
  do { x = b[at.i++]!; z += (x & 127) * mul; mul *= 128; } while (x & 128);
  return z;
}

/** A number: an integer as a zigzag varint shifted left one (low bit 0), anything else as 1 then its float64 bytes. */
function putNum(out: number[], v: number): void {
  if (Number.isInteger(v) && Math.abs(v) < MAX_INT && !Object.is(v, -0)) {
    putUvarint(out, (v >= 0 ? v * 2 : -v * 2 - 1) * 2);
  } else {
    out.push(1);
    f64[0] = v;
    for (let i = 0; i < 8; i++) out.push(f64b[i]!);
  }
}
function getNum(b: readonly number[], at: { i: number }): number {
  const z = getUvarint(b, at);
  if (z === 1) { for (let i = 0; i < 8; i++) f64b[i] = b[at.i++]!; return f64[0]!; }
  const h = z / 2;
  return h % 2 === 0 ? h / 2 : -(h + 1) / 2;
}

/**
 * A table column by column. Column 0 is the group (the game for plays, the play for inputs): it is packed as deltas
 * over the whole table, and every other delta column restarts at each new group.
 */
function packTable(rows: readonly number[][], cols: readonly { delta: boolean }[]): string {
  const out: number[] = [];
  cols.forEach((c, ci) => {
    let prev = 0, g = NaN;
    for (const r of rows) {
      if (ci > 0 && r[0] !== g) { g = r[0]!; prev = 0; }
      const v = r[ci]!;
      putNum(out, c.delta && Number.isInteger(v) ? v - prev : v);
      prev = Number.isInteger(v) ? v : 0;
    }
  });
  return toBase64(out);
}

function unpackTable(s: string, n: number, cols: readonly { delta: boolean }[]): number[][] {
  const b = fromBase64(s), at = { i: 0 };
  const rows = Array.from({ length: n }, () => new Array<number>(cols.length).fill(0));
  cols.forEach((c, ci) => {
    let prev = 0, g = NaN;
    for (const r of rows) {
      if (ci > 0 && r[0] !== g) { g = r[0]!; prev = 0; }
      const x = getNum(b, at), v = c.delta && Number.isInteger(x) ? prev + x : x;
      r[ci] = v;
      prev = Number.isInteger(v) ? v : 0;
    }
  });
  // A table reads exactly its bytes: one that runs short (or long) is damaged, not zeros.
  if (at.i !== b.length) throw new Error(`packed table: read ${at.i} of ${b.length} bytes`);
  return rows;
}

export function packWarehouse(wh: Warehouse): PackedWarehouse {
  const { plays, inputs, moves, players, ...rest } = wh;
  return { v: 7, dims: { ...rest, ...packPlayers(players) }, rows: { plays: plays.length, inputs: inputs.length, moves: moves.length }, plays: packTable(plays, PLAY_COLUMNS), inputs: packTable(inputs, INPUT_COLUMNS), moves: packTable(moves, MOVE_COLUMNS) };
}

export function unpackWarehouse(p: PackedWarehouse): Warehouse {
  if (typeof p.v === 'number' && p.v > PLAY_LOG.schema) throw new Error(`play log pack v${String(p.v)} is newer than this game reads (v2 to v${PLAY_LOG.schema}): update the game to open it`);
  if (p.v !== 2 && p.v !== 3 && p.v !== 4 && p.v !== 5 && p.v !== 6 && p.v !== 7) throw new Error(`play log pack v${String(p.v)}: this reads v2 to v${PLAY_LOG.schema}`);
  const { ratingKeys, players, ...d } = p.dims;
  // v2 has no target or tracking columns, v3 no move columns: those rows read 'none' (not recorded).
  const upTo = p.v === 2 ? COL.target : p.v === 3 ? COL.moves : PLAY_COLUMNS.length;
  const none = PLAY_COLUMNS.slice(upTo).map((c) => (MINUS_ONE.has(c.id) ? -1 : 0));
  const plays = unpackTable(p.plays, p.rows.plays, PLAY_COLUMNS.slice(0, upTo)).map((r) => (none.length ? [...r, ...none] : r));
  return { games: d.games, players: unpackPlayers(ratingKeys, players), units: d.units, contexts: d.contexts, programs: d.programs, calls: d.calls, families: d.families, layers: d.layers, strings: d.strings, plays, inputs: unpackTable(p.inputs, p.rows.inputs, INPUT_COLUMNS), moves: p.v >= 4 && p.moves ? unpackMoves(p) : [] };
}

/** fact_move; a v4 pack has no `after` column: it reads `MOVE_AFTER_NONE`. */
function unpackMoves(p: PackedWarehouse): number[][] {
  const cols = p.v >= 5 ? MOVE_COLUMNS : MOVE_COLUMNS.slice(0, MCOL.after);
  const rows = unpackTable(p.moves!, p.rows.moves ?? 0, cols);
  return p.v >= 5 ? rows : rows.map((r) => [...r, MOVE_AFTER_NONE]);
}

/** A pack's size as stored (JSON text), in characters. */
export const packedSize = (p: PackedWarehouse): number => JSON.stringify(p).length;
