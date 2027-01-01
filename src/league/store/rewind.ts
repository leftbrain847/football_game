/**
 * Going back: any point in a league's history as a new file, the original untouched (J, 2026-12-04: "rewind to any
 * point in history and save a new file from there"). Pure.
 *
 * - A season's start: its snapshot (season_log.ts, v2) is the world as that season began, but for what only grows
 *   with age (the hall, and history older than the full-film seasons). Those are cut from any later save of the same
 *   league: a history entry is never changed once written (only slimmed, the same way, as it ages: film.ts), and a hall
 *   entry is written in the offseason after its player's last season. So the world comes back exactly (tested against
 *   a league simply simmed to that point).
 * - A week inside a season: that season's start, then its games re-played to the end of the week (deterministic). The
 *   year in progress goes into the new file as a checkpoint (`YearCheckpoint`, `extra.leagueYear`), the same one a
 *   run stopped mid-season leaves: simming the file picks the year up from there.
 *
 * A new file gets its own place in the plays store (`extra.plays`, chunks.ts `PlaysLineage`): its seasons from the
 * rewind point on are its own; the ones before are read from the file it came from.
 */
import { INTERVIEWS_KEY } from '../../franchise/mind/interviews';
import { PHONE_KEY } from '../../franchise/trade/calls';
import type { FranchiseState, TeamId } from '../../franchise/types';
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig, type LeagueSimConfig } from '../config';
import { epRulesKey } from '../adapt/ep_table';
import { adaptInUse } from '../learning/state';
import { bootToPlay, type EpLearning } from '../ep_bootstrap';
import type { EpModel } from '../adapt/epa';
import type { Dealt } from '../trait_practice';
import type { Warehouse } from '../playlog';
import { LOG_ORDER, pendingJobs, startYear, stepYear, weekLog, type AheadGame, type YearJob, type YearLogPart } from '../runner';
import type { GameResult } from '../match';
import { playoffJobs, PLAYOFF_WEEK, type GameJob, type PlayoffGame } from '../season';
import type { PlayerWeek } from '../warehouse/lines';
import { franchiseOf, leagueFor, withLeague, worldOf, type LeagueSave } from '../saved';
import { decidesIn, DECIDES_KEY } from '../decide/settings';
import type { LeagueSeason } from '../season';
import { epStartDue, epStarting, firstPractice, practiceDue, practicing, ruledOf, type LeagueWorld } from '../world';
import { WRITER_KEY } from '../writer/store';
import { lineageOf, type PlaysLineage } from './chunks';
import { asPlayed } from '../learning/as_played';
import { checkEngine, configOfSnapshot, type SeasonSnapshot } from './season_log';

// --- the year in progress -------------------------------------------------------------------------------------------

/** A finished week of a year in progress, as the store's `part` chunk keeps it (plain data: the log unpacked). */
export interface WeekPart { week: number; log: Warehouse; rows: PlayerWeek[] }

/** Parts back into a year's logs (`resumeYear`'s `logs`). */
export const partsToLogs = (parts: readonly WeekPart[]): YearLogPart[] => [...parts].sort((a, b) => a.week - b.week).map((p) => ({ order: p.week * LOG_ORDER.week, log: p.log, rows: p.rows }));

/** Where a franchise keeps its year in progress. */
export const CHECKPOINT_KEY = 'leagueYear';
/** Where it keeps the games the person played this year (src/league/myseason/played.ts). */
export const PLAYED_KEY = 'seasonPlayed';
/** Where it keeps the picks made so far in this offseason's draft room (src/league/myseason/draft.ts). */
export const SEASON_DRAFT_KEY = 'seasonDraft';
/** Where it keeps his word on the coming summer (src/league/myseason/summer.ts). */
export const SEASON_SUMMER_KEY = 'seasonSummer';
/** What a franchise keeps about its year in progress: never part of the world the year is simmed from. */
export const YEAR_KEYS = [CHECKPOINT_KEY, PLAYED_KEY, SEASON_DRAFT_KEY, SEASON_SUMMER_KEY] as const;

/**
 * A league year stopped after a finished week: the regular season as it stood (`runner.ts` `resumeYear` picks it up),
 * and a check of the world the year began from (a file changed since is carried on from its next game: `carryYear`;
 * weeks already played never play again).
 */
export interface YearCheckpoint {
  kind: 'year-checkpoint';
  v: 1;
  year: number;
  /** Regular-season weeks finished. */
  week: number;
  season: LeagueSeason;
  check: number;
  /**
   * The rulebook each stretch of the year was played under, from regular-season week `week` on (past the last week:
   * the playoffs). A rule changes whenever it's confirmed and applies from the next game (J, 2026-12-11): a change
   * adds a stretch (`carryYear`), so the games before it keep their rules on record. Absent: a save from before.
   */
  eras?: RulesEra[];
  /**
   * The game check (`gameCheckOf`) of the world as the year began, kept only while nothing a game reads has changed:
   * the first such edit that `carryYear` stamps drops it for good, even if a later edit puts the world back. An edit
   * nothing in a game reads (a follow, a saved view, the draft watchlist) keeps it. Only a year that has it plays its
   * weeks again (the same games); any other (and a save from before it, whose `from` was a check of the whole world
   * and so never matches) never does.
   */
  from?: number;
  /**
   * `from` was dropped only by edits made after the year's last game (the season over, the draft room's pause): the
   * season's games are all as a sim from its start plays them, though its offseason isn't. Absent: dropped while
   * games were still to play (or not dropped).
   */
  afterGames?: true;
  /**
   * The playoffs so far when the year stopped part-way through them (a pause before the person's game,
   * src/league/myseason): what the screens show. The year resumes from `season` (the regular season's end) and plays
   * them again, the same games.
   */
  bracket?: Bracket;
}

/**
 * Playoff games played so far, and the one due next (null: none). `results`: those games' results, so a year resumed
 * after an edit keeps them instead of playing them again (absent: a save from before).
 */
export interface Bracket { games: PlayoffGame[]; next: GameJob | null; results?: GameResult[] }

/** A stretch of a year under one rulebook: from regular-season week `week` on. */
export interface RulesEra { week: number; rules: DeepPartial<GameConfig> }

/** What a year's checkpoints carry on, whatever was edited: the world's check as the year began, the rules' stretches. */
export interface YearKeep { from?: number; eras?: RulesEra[]; afterGames?: true }

/** The year's stretches with `rules` in effect from week `week` on (unchanged when they already are). */
export function erasWith(eras: readonly RulesEra[] | undefined, week: number, rules: DeepPartial<GameConfig>): RulesEra[] {
  const list = (eras ?? []).filter((e) => e.week < week);
  const last = list.at(-1);
  return last && checkOf(last.rules) === checkOf(rules) ? list : [...list, { week, rules }];
}

/** A 32-bit check of a value (FNV-1a over its JSON): the same world, the same check. */
export function checkOf(v: unknown): number {
  const s = JSON.stringify(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/**
 * A checkpoint of the year, if it stands between weeks (none in the middle of a week or of the playoffs), or once the
 * season is over (its offseason not yet run). `keep`: what it carries on; without a `from` the year never plays its
 * weeks again (pass the year's own, never a guess).
 */
export function checkpointOf(j: YearJob, check: number, keep: YearKeep = {}): YearCheckpoint | null {
  const between = j.week.length === 0 && (j.stage === 'season' || j.stage === 'offseason' || (j.stage === 'playoffs' && j.playoffs?.played === 0));
  if (!between || j.season.week === 0) return null;
  return { kind: 'year-checkpoint', v: 1, year: j.season.year, week: j.season.week, season: j.season, check, ...keepOf(j, keep) };
}

/**
 * Where a year stopped, as a checkpoint: between weeks or with the season over as `checkpointOf`; part-way through the
 * playoffs, the regular season's end with the bracket so far (resuming plays those games again: the same games).
 */
export function pauseCheckpoint(j: YearJob, check: number, keep: YearKeep = {}): YearCheckpoint | null {
  if (j.stage === 'playoffs' && j.playoffs && j.playoffs.played > 0 && j.week.length === 0) {
    return { kind: 'year-checkpoint', v: 1, year: j.season.year, week: j.season.week, season: j.season, check, ...keepOf(j, keep), bracket: { ...bracketOf(j), results: j.playoffs.fed.map(({ log: _log, ...r }) => r) } };
  }
  return checkpointOf(j, check, keep);
}

/** A checkpoint's `from` and `eras` (a year with none on record yet: all of it under its starting rules). */
const keepOf = (j: YearJob, keep: YearKeep): YearKeep => ({ ...(keep.from !== undefined ? { from: keep.from } : {}), ...(keep.afterGames ? { afterGames: true as const } : {}), eras: keep.eras ?? [{ week: 1, rules: j.start.rules }] });

/**
 * The playoff games a checkpoint kept (`Bracket.results`) as games handed back when they come due (`withAhead`), for
 * the year resumed at the regular season's end: walked from the results, no game is played.
 */
export function bracketAhead(j: YearJob, results: readonly GameResult[]): AheadGame[] {
  if (j.stage !== 'playoffs' || !j.playoffs) return [];
  const g = playoffJobs(j.start.franchise, j.season, j.ruled), out: AheadGame[] = [];
  let n = g.next();
  for (const r of results) {
    if (n.done) break;
    out.push({ job: n.value, result: r });
    n = g.next(r);
  }
  return out;
}

/** The playoff games handed back so far, and the next one due (walked again from the results: no game is played). */
export function bracketOf(j: YearJob): Bracket {
  if (j.stage !== 'playoffs' || !j.playoffs) return { games: [], next: null };
  const g = playoffJobs(j.start.franchise, j.season, j.ruled), games: PlayoffGame[] = [];
  let n = g.next();
  for (const r of j.playoffs.fed) {
    if (n.done) break;
    const job = n.value;
    games.push({ round: (job.week ?? PLAYOFF_WEEK) - PLAYOFF_WEEK, home: job.home, away: job.away, score: r.score, ot: r.overtime, winner: r.winner ?? job.home });
    n = g.next(r);
  }
  return { games, next: n.done ? null : n.value };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The franchise's year in progress, or null. */
export function checkpointIn(state: FranchiseState): YearCheckpoint | null {
  const c = state.extra?.[CHECKPOINT_KEY];
  if (!(isObj(c) && c['kind'] === 'year-checkpoint' && c['v'] === 1 && isObj(c['season']) && typeof c['week'] === 'number')) return null;
  // A malformed start check or rules record is read as a save from before them (none).
  const erasOk = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && v.every((e) => isObj(e) && typeof e['week'] === 'number' && isObj(e['rules']));
  if ((c['eras'] !== undefined && !erasOk(c['eras'])) || (c['from'] !== undefined && typeof c['from'] !== 'number') || (c['afterGames'] !== undefined && c['afterGames'] !== true)) {
    const { eras, from, afterGames, ...rest } = c;
    return { ...(rest as unknown as YearCheckpoint), ...(erasOk(eras) ? { eras: eras as RulesEra[] } : {}), ...(typeof from === 'number' ? { from } : {}), ...(afterGames === true ? { afterGames } : {}) };
  }
  return c as unknown as YearCheckpoint;
}

/** The franchise with this year in progress (null: none). */
export function withCheckpoint(state: FranchiseState, cp: YearCheckpoint | null): FranchiseState {
  const extra = { ...state.extra };
  if (cp) extra[CHECKPOINT_KEY] = cp;
  else delete extra[CHECKPOINT_KEY];
  return { ...state, extra };
}

/** The franchise without what it keeps about its year in progress (`YEAR_KEYS`). */
export function withoutYear(state: FranchiseState): FranchiseState {
  if (!YEAR_KEYS.some((k) => state.extra?.[k] !== undefined)) return state;
  const extra = { ...state.extra };
  for (const k of YEAR_KEYS) delete extra[k];
  return { ...state, extra };
}

/**
 * The finished world with its season's record stamped (`SeasonSummary.changedWhilePlayed`, `changedAfterGames`), and
 * the year's rules stretches when the rules changed during it.
 */
export function withYearRecord(w: LeagueWorld, year: number, o: { eras: readonly RulesEra[] | undefined; changed: boolean; afterGames: boolean }): LeagueWorld {
  const eras = o.eras?.length && !(o.eras.length === 1 && o.eras[0]!.week === 1) ? { eras: [...o.eras] } : {};
  return { ...w, history: w.history.map((h) => (h.year === year ? { ...h, ...eras, changedWhilePlayed: o.changed, changedAfterGames: o.afterGames } : h)) };
}

/**
 * Keys of the franchise's `extra` no game, sim or offseason reads, so an edit to them alone leaves the year's games
 * as they were: the explorer's saved views, the draft watchlist (the person's own list; the AI never reads it), who
 * he interviewed (franchise/mind/interviews.ts: only what he knows of a man), the writer's book (../writer/store.ts:
 * he only reports), the trade call last answered (franchise/trade/calls.ts).
 * Followed players (`career.follow`) too: they only pick which snaps a season keeps, whose moments are written and
 * whose story is kept when he retires (`LeagueWorld.kept`).
 * Anything not listed here counts as a change to the games.
 * If any sim, AI, offseason or draft code ever reads one of these (or `career.follow`), take it out of here.
 */
export const NOT_GAMES = ['explore', 'watch', INTERVIEWS_KEY, WRITER_KEY, PHONE_KEY] as const;

/** A check of everything in the world a game, the sim or the offseason reads (`checkOf` minus `NOT_GAMES` and follows). */
export function gameCheckOf(w: LeagueWorld): number {
  const extra: Record<string, unknown> = { ...w.franchise.extra };
  for (const k of NOT_GAMES) delete extra[k];
  // Who decides (../decide): only who sets the depth chart is read while games are played. The rest is about the summer,
  // which reads his word on it (as it does the draft room's picks), never the settings.
  const depth = decidesIn(w.franchise)?.who.depth ?? 'staff';
  if (depth === 'staff') delete extra[DECIDES_KEY]; else extra[DECIDES_KEY] = depth;
  const c = extra['career'];
  if (isObj(c)) {
    const { follow: _f, ...rest } = c;
    // A career record holding nothing but follows is no record to a game: it checks as a file with none (the first
    // follow in a file with no record yet writes an empty one around it; it counted as a change to the games).
    if (Object.values(rest).every((v) => (Array.isArray(v) ? v.length === 0 : isObj(v) && Object.keys(v).length === 0))) delete extra['career'];
    else extra['career'] = rest;
  }
  return checkOf({ ...w, franchise: { ...w.franchise, extra } });
}

/** The world a year starts from, as the sim builds it: the franchise without its year in progress. */
export const yearWorld = (state: FranchiseState): LeagueWorld => worldOf(withoutYear(state));

/**
 * The franchise with its checkpoint stamped for the file as it is now, when it's this year's but the file changed
 * since (a depth chart, a trade, a follow, a game the person played): the year carries on with the change from its
 * next game instead of starting over. Otherwise the franchise as it is.
 */
export function carryYear(state: FranchiseState, world: LeagueWorld = yearWorld(state)): FranchiseState {
  const cp = checkpointIn(state);
  if (!cp || cp.year !== world.franchise.clock.year) return state;
  const check = checkOf(world);
  if (cp.check === check) return state;
  // A rule changed: from the next game on (the games before keep theirs on record).
  const eras = cp.eras ? erasWith(cp.eras, cp.week + 1, world.rules) : undefined;
  const { from, afterGames, ...rest } = cp;
  // Nothing a game reads changed (a follow, a saved view): the year is as unchanged as it was.
  if (from !== undefined && from === gameCheckOf(world)) return withCheckpoint(state, { ...cp, check, ...(eras ? { eras } : {}) });
  // Else the year is changed for good: no `from` (games played under the change can't be played again, even if the
  // change is undone). Dropped with every game played (the draft room's pause): only the offseason changed.
  const over = cp.season.champion !== null && cp.season.champion !== undefined;
  const late = from !== undefined ? over : afterGames === true;
  return withCheckpoint(state, { ...rest, check, ...(eras ? { eras } : {}), ...(late ? { afterGames: true as const } : {}) });
}

/** The checkpoint, if it still fits the file (the same year, from the same world); else null. */
export function usableCheckpoint(state: FranchiseState, world: LeagueWorld = yearWorld(state)): YearCheckpoint | null {
  const cp = checkpointIn(state);
  return cp && cp.year === world.franchise.clock.year && cp.check === checkOf(world) ? cp : null;
}

/**
 * Is there a bootstrap sim to run before this file's year can start or go on (one expected-points source,
 * ../ep_bootstrap.ts: a league's first season under a rulebook)? Not when the switch is off, the saved league already
 * carries this year's start for its rules, the league has enough film of this game, or the year in progress keeps its
 * own (`LeagueSeason.ep` in the checkpoint). Cheap: reads only.
 */
export function rulesToLearn(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): boolean {
  // The teams' practice under the house rules and the changed physics (../trait_practice.ts), the same way.
  return practiceDue(yearWorld(state), cfg) || epToLearn(state, cfg);
}

/** What the coming season's learning starts with: the practice games (none), or what the teams practice. */
export const learnsFirst = (state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): 'rules' | 'physics' | 'trial' | null => (epToLearn(state, cfg) ? null : firstPractice(yearWorld(state), cfg));

/** Is the bootstrap sim itself due (not only the teams' practice)? */
export function epToLearn(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): boolean {
  const w = yearWorld(state), game = ruledOf(w, cfg).game;
  if (!epStartDue(w, game)) return false;
  const cp = usableCheckpoint(carryYear(state, w), w);
  return cp?.season.ep?.key !== epRulesKey(game.engine);
}

/**
 * The practice games `learningRules` would play for this file, for a caller that plays them itself (the league sim's
 * workers): on which franchise, under which game, which sim (`bootstrapJobs`). Null: it would play none.
 */
export function practiceGames(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): { franchise: FranchiseState; game: GameSimConfig; seed: number; games: number } | null {
  if (!rulesToLearn(state, cfg)) return null;
  const w = yearWorld(state), game = ruledOf(w, cfg).game;
  const sim = epStartDue(w, game) ? bootToPlay(w.franchise, adaptInUse(w), game) : null;
  return sim ? { franchise: w.franchise, game, ...sim } : null;
}

/**
 * The file with its coming season's expected-points start worked out and saved in its league (`LeagueWorld.ep`), a
 * bootstrap game at a time: each `next()` plays one and yields how far the sim is; the return value is the file to
 * save, or `state` itself when there was nothing to learn (`rulesToLearn`). Every host that starts or resumes a year
 * from this file after that only reads the start (`startYear`, `resumeYear`), so the sim is run once per league, year
 * and rulebook, never again on open. Run it before the year's first game is built (the league sim, your own game).
 * `played`: the bootstrap's samples when the caller ran the games `practiceGames` named; then none are played here.
 */
export function learningRules(state: FranchiseState, cfg?: LeagueSimConfig, played?: EpModel): Generator<EpLearning, FranchiseState, void>;
/** `dealt`: the teams' practice asks for its games (`PracticeAsk`) in place of playing them here. */
export function learningRules(state: FranchiseState, cfg: LeagueSimConfig, played: EpModel | undefined, dealt: boolean): Dealt<EpLearning, FranchiseState>;
export function* learningRules(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, played?: EpModel, dealt = false): Dealt<EpLearning, FranchiseState> {
  if (!rulesToLearn(state, cfg)) return state;
  const w = yearWorld(state), started = yield* (epStarting(w, ruledOf(w, cfg).game, played) as Generator<EpLearning, LeagueWorld, unknown>);
  const world = yield* practicing(started, cfg, dealt);
  return withLeague(state, { ...leagueFor(state), ...(world.ep ? { ep: world.ep } : {}), ...(world.traits ? { traits: world.traits } : {}), ...(world.physicsTraits ? { physicsTraits: world.physicsTraits } : {}), ...(world.adaptNew ? { adaptNew: world.adaptNew } : {}) });
}

// --- going back -------------------------------------------------------------------------------------------------

/**
 * The world as season `snap.season` began, whole: the snapshot, plus the older history and the hall from a later save
 * of the same league (`later`; null: the snapshot's league had no earlier seasons kept anywhere).
 */
export function worldAtSeason(snap: SeasonSnapshot, later: Pick<LeagueSave, 'history' | 'hall'> | null): LeagueWorld {
  if (snap.v !== 2) throw new Error(`the ${snap.season} snapshot is from before files could start from it (v${snap.v})`);
  const tail = snap.world.history, firstTail = tail[0]?.year ?? snap.season;
  const older = (later?.history ?? []).filter((h) => h.year < firstTail);
  const hall = (later?.hall ?? []).filter((h) => h.last < snap.season);
  return { ...snap.world, history: [...older, ...tail], hall };
}

export interface NewFile {
  /** The new file's franchise (save it in a new slot). */
  state: FranchiseState;
  /** Its own place in the plays store, and where its earlier seasons are. */
  lineage: PlaysLineage;
  /** The season and week it starts at (week 0: the season's start). */
  season: number;
  week: number;
  /** Logs and player rows of the weeks re-played (week 1…), for the new file's `part` chunks. */
  parts: WeekPart[];
}

/** A new world key for a file started from `parent` at `season` (`n`: how many files came from it before). */
export const branchKey = (parent: PlaysLineage, season: number, n: number): string => `${parent.world}~${season}${n ? `.${n}` : ''}`;

/**
 * A new file from a season's start (`week` 0) or the end of one of its regular-season weeks. `from`: the file being
 * rewound (its later history and hall, its lineage). `step` plays the re-played weeks (default: here, game by game;
 * the client passes its worker pool). The original file is not touched.
 */
export async function newFileFrom(
  snap: SeasonSnapshot, from: FranchiseState, o: { week?: number; key: string; userTeamId?: TeamId | null; config?: LeagueSimConfig; play?: (j: YearJob) => Promise<YearJob> },
): Promise<NewFile> {
  checkEngine(snap);
  const later = (from.extra?.['league'] as LeagueSave | undefined) ?? null;
  const world = worldAtSeason(snap, later);
  const parent = lineageOf(from);
  const lineage: PlaysLineage = { world: o.key, parent: { world: parent.world, from: snap.season, ...(parent.parent ? { lineage: parent } : {}) } };
  const user = o.userTeamId !== undefined ? o.userTeamId : (snap.userTeamId ?? from.userTeamId ?? null);
  let state = franchiseOf(world, user);
  state = { ...state, extra: { ...state.extra, plays: lineage } };
  state = withCheckpoint(state, null);
  const week = Math.max(0, Math.floor(o.week ?? 0));
  if (!week) return { state, lineage, season: snap.season, week: 0, parts: [] };
  // Re-play the weeks from the world the new file's sim will start from (so its checkpoint fits it).
  const w = yearWorld(state);
  // These weeks go by the parts they were played by; the file's own games, from the next on, by today's (../learning/as_played.ts).
  const then = asPlayed(w, snap.learning);
  let j = startYear(then, o.config ?? configOfSnapshot(snap), { log: true });
  // One week at a time: `play` hands back the year with the week's games in.
  const play = o.play ?? (async (x: YearJob) => { let y = x; const at = y.season.week; while (y.stage === 'season' && y.season.week === at && pendingJobs(y).length) y = stepYear(y); return y; });
  while (j.stage === 'season' && j.season.week < week) j = await play(j);
  // A new file's year is unchanged from its start: its weeks may be played again (`from`). Not when the parts moved in between:
  // half the year by one set and half by another is no year a sim from its start would play.
  const cp = checkpointOf(j, checkOf(w), then === w ? { from: gameCheckOf(w) } : {});
  if (!cp) return { state, lineage, season: snap.season, week: 0, parts: [] };
  const parts: WeekPart[] = [];
  for (let k = 1; k <= cp.week; k++) { const p = weekLog(j, k); if (p) parts.push({ week: k, log: p.log, rows: p.rows ?? [] }); }
  return { state: withCheckpoint(state, cp), lineage, season: snap.season, week: cp.week, parts };
}
