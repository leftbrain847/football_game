/**
 * `simYear` in small steps, so a screen can show progress and stay responsive between them. A year is plain data
 * (`YearJob`); what it needs next is a list of game jobs (`pendingJobs`: the rest of this week, or the next playoff
 * game) and their results go back in with `withResults`, whoever played them: this thread one at a time (`stepYear`)
 * or a pool of workers in parallel (src/client/league/pool.ts). A week's results are folded in with `applyWeek` once
 * all are in, in any order. The same world comes out as `simYear` gives, bit for bit (tests hold both paths). Pure and
 * seeded; the playoffs run on a generator, so a job is stepped forward once (don't step the same job twice).
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from './config';
import { emptyTape, type GameResult } from './match';
import { emptyBox } from '../franchise';
import { mergeWarehouses, type Warehouse } from './playlog';
import { playerWeeksOf, type PlayerInfo, type PlayerWeek } from './warehouse/lines';
import { chartRoles } from './production/role';
import { applyWeek, gameFranchise, newSeason, nextWeekGames, playJob, playoffJobs, PLAYOFF_WEEK, regularSeasonOver, weekJobs, withFilm, type GameContext, type GameJob, type LeagueSeason } from './season';
import { stampSpeed } from './adapt/speed';
import { newLearning } from './learning/config';
import { stampLearning } from './learning/stamp';
import { adaptInUse } from './learning/state';
import { afterSeason, coachingOf, epStartOf, weekStep, withEpStart, withSeasonStart, type LeagueWorld, type SummerPiece, type SummerTask } from './world';
import { DEFAULT_ONE_EP, epRulesKey } from './adapt/ep_table';
import type { SeasonBoot } from './ep_bootstrap';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig } from './adapt/learn';
import type { TeamId } from '../franchise/types';
import type { DraftPick } from '../franchise/draft';
import type { SummerCalls } from './cap';

export type YearStage = 'season' | 'playoffs' | 'offseason' | 'done';

export interface YearJob {
  /** The world as the year began (the result replaces it). */
  start: LeagueWorld;
  ruled: LeagueSimConfig;
  cfg: LeagueSimConfig;
  /** What every game this year shares (a worker is sent it once a year). */
  context: GameContext;
  season: LeagueSeason;
  /** This week's results so far (folded in once the week is complete). */
  week: GameResult[];
  stage: YearStage;
  /** The postseason in progress: the next game to play, and the games played so far. */
  playoffs: { jobs: Generator<GameJob, LeagueSeason, GameResult>; next: GameJob; played: number; fed: GameResult[] } | null;
  /** The finished world (stage `done`). */
  world: LeagueWorld | null;
  /**
   * The year's play logs as games come in (`startYear(..., { log: true })` only), each with its place in the season
   * (`order`), so the merged log is the same whichever order the games finished in. Null: no log is kept.
   */
  logs?: YearLogPart[] | null;
  /**
   * The draft room's picks for this year's offseason (src/league/myseason): the person's picks as made, the AI the
   * rest. Absent: the AI drafts for every team, the person's too.
   */
  draft?: DraftPick[];
  /** The person's word on this year's offseason (src/league/myseason/summer.ts). Absent: his staff's, as every team's. */
  summer?: SummerCalls;
  /** The person's team, for the offseason (`AfterSeasonOptions.team`). */
  team?: TeamId;
}

/** Some of the year's games: their play log, their place in the season, and their player rows (one per player per game). */
export interface YearLogPart { order: number; log: Warehouse; rows?: PlayerWeek[] }

export interface YearOptions {
  /** Keep every game's play log (./playlog.ts); `yearLog` merges them. The world comes out the same either way. */
  log?: boolean;
  /** A season's kept expected-points start (`LeagueSeason.ep`): `resumeYear` hands it over so nothing is worked out again. */
  epStart?: SeasonBoot;
}

/** Where a game sits in the season's log: regular-season week and schedule slot, then the playoffs in order. */
export const LOG_ORDER = { week: 1000, playoffs: 1_000_000 };

/** A year ready to play. */
export function startYear(w0: LeagueWorld, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, o: YearOptions = {}): YearJob {
  const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w0.rules) as DeepPartial<GameConfig> } };
  // One expected-points source: the season's start is the one handed in (a checkpoint's), else the world's, worked out
  // here if the world has none yet; it goes on the season, so the checkpoint carries it and a resume reads it.
  const w1: LeagueWorld = o.epStart ? { ...w0, ep: { key: o.epStart.key, boot: o.epStart.boot, year: w0.franchise.clock.year } } : withEpStart(w0, ruled.game), w = withSeasonStart(w1, cfg), start = o.epStart ?? epStartOf(w, ruled.game);
  const season: LeagueSeason = { ...newSeason(w.franchise, ruled), ...(start ? { ep: { key: start.key, boot: start.boot } } : {}) }, coaching = coachingOf(w, ruled.game, start);
  const context = withFilm({ franchise: gameFranchise(w.franchise), game: ruled.game, ...(coaching ? { coaching } : {}), ...(o.log ? { log: true } : {}), learnBase: w.tendencies ?? {} }, season);
  return afterWeek({ start: w, ruled, cfg, context, season, week: [], stage: 'season', playoffs: null, world: null, ...(o.log ? { logs: [] } : {}) });
}

/**
 * A year picked up after its last finished regular-season week: `season` as it stood then (`YearJob.season` with no
 * game of the next week in), on the world the year began from. The same year as if it had been played straight
 * through (the film the staffs see comes from the season alone). `logs`: those weeks' play logs (`weekLogs`), when
 * the year keeps them.
 */
export function resumeYear(w: LeagueWorld, cfg: LeagueSimConfig, season: LeagueSeason, o: YearOptions & { logs?: YearLogPart[] } = {}): YearJob {
  // The season's own expected-points start, if it is for the game now in force: read, never worked out again.
  const kept = season.ep && (cfg.game.oneEp ?? DEFAULT_ONE_EP).enabled && season.ep.key === epRulesKey(deepMerge(cfg.game.engine as GameConfig, w.rules)) ? season.ep : undefined;
  const j = startYear(w, cfg, { ...o, ...(kept ? { epStart: kept } : {}) });
  // Not for this game (the rulebook changed since): the season carries the new one from here on.
  if (!kept && j.season.ep) season = { ...season, ep: j.season.ep };
  else if (!j.season.ep && season.ep) { const { ep: _e, ...rest } = season; season = rest; }
  if (season.year !== j.season.year) throw new Error(`a ${season.year} checkpoint can't resume the ${j.season.year} season`);
  if (season.week === 0) return j;
  // Set to another speed (./adapt/speed.ts), or another way of learning (./learning), since: the season says from which week.
  season = stampLearning(stampSpeed(season, w.franchise), w.franchise);
  // A finished season (its champion crowned): the offseason is next.
  if (season.champion !== null) return { ...j, season, context: withFilm(j.context, season), stage: 'offseason', ...(o.log ? { logs: [...(o.logs ?? [])] } : {}) };
  return afterWeek({ ...j, season, context: withFilm(j.context, season), ...(o.log ? { logs: [...(o.logs ?? [])] } : {}) });
}

/** A finished week's games' logs and player rows, merged in season order (week: 1-based, as `LeagueSeason.week` counts). */
export function weekLog(j: YearJob, week: number): YearLogPart | null {
  const parts = (j.logs ?? []).filter((x) => Math.floor(x.order / LOG_ORDER.week) === week && x.order < LOG_ORDER.playoffs).sort((a, b) => a.order - b.order);
  return parts.length ? { order: week * LOG_ORDER.week, log: mergeWarehouses(parts.map((x) => x.log)), rows: parts.flatMap((x) => x.rows ?? []) } : null;
}

/** The playoff games' logs and player rows, merged in order, as one part (`PLAYOFF_WEEK` its week); null: none kept. */
export function playoffsLog(j: YearJob): YearLogPart | null {
  const parts = (j.logs ?? []).filter((x) => x.order >= LOG_ORDER.playoffs).sort((a, b) => a.order - b.order);
  return parts.length ? { order: PLAYOFF_WEEK * LOG_ORDER.week, log: mergeWarehouses(parts.map((x) => x.log)), rows: parts.flatMap((x) => x.rows ?? []) } : null;
}

/** A result's log kept aside (the season never holds it), at its place in the season. */
function keepLog(j: YearJob, r: GameResult, order: number): { j: YearJob; r: GameResult } {
  if (!r.log) return { j, r };
  const { log, ...rest } = r;
  if (!j.logs) return { j, r: rest };
  // Hosts that don't label jobs with their season still get it on the game row.
  const games = log.games.map((g) => (g.season === undefined ? { ...g, season: j.season.year } : g));
  // The job's week (playoffs: PLAYOFF_WEEK + round) is on the game row; from the log order if a host left it off.
  const week = games[0]?.week ?? (order >= LOG_ORDER.playoffs ? PLAYOFF_WEEK : Math.floor(order / LOG_ORDER.week));
  const rows = playerWeeksOf({ season: j.season.year, week, home: r.home, away: r.away, box: r.box }, log, playerInfoOf(j.start.franchise));
  return { j: { ...j, logs: [...j.logs, { order, log: { ...log, games }, rows }] }, r: rest };
}

/** Who each player is as the year began (the player rows keep it: retired players leave the franchise). */
const infos = new WeakMap<object, WeakMap<object, Record<string, PlayerInfo>>>();
export function playerInfoOf(f: LeagueWorld['franchise']): Record<string, PlayerInfo> {
  const byCharts = infos.get(f.players) ?? new WeakMap<object, Record<string, PlayerInfo>>();
  infos.set(f.players, byCharts);
  let m = byCharts.get(f.depthCharts);
  if (!m) {
    // Where the year's opening depth charts use each player (the role he plays: src/league/production).
    const charts = chartRoles(Object.values(f.depthCharts).map((c) => c.slots));
    m = Object.fromEntries(Object.values(f.players).map((p) => { const chart = charts.get(p.id); return [p.id, { name: `${p.firstName} ${p.lastName}`, pos: p.position, born: p.birthYear, ...(chart ? { chart } : {}) }]; }));
    byCharts.set(f.depthCharts, m);
  }
  return m;
}

/** The year's player rows so far (one per player per game), in season order. */
export const yearWeeks = (j: YearJob): PlayerWeek[] => [...(j.logs ?? [])].sort((a, b) => a.order - b.order).flatMap((x) => x.rows ?? []);

/** Who each player is, as the year began. */
export const yearInfo = (j: YearJob): Record<string, PlayerInfo> => playerInfoOf(j.start.franchise);

/** The year's play log so far, games in season order (null when the year keeps none). */
export function yearLog(j: YearJob): Warehouse | null {
  if (!j.logs) return null;
  return mergeWarehouses([...j.logs].sort((a, b) => a.order - b.order).map((x) => x.log));
}

/** Past the regular season: the postseason starts (its first game is due), or the offseason when it has none. */
function afterWeek(j: YearJob): YearJob {
  if (!regularSeasonOver(j.season)) return j;
  const jobs = playoffJobs(j.start.franchise, j.season, j.ruled), first = jobs.next();
  return first.done ? { ...j, season: first.value, stage: 'offseason' } : { ...j, stage: 'playoffs', playoffs: { jobs, next: first.value, played: 0, fed: [] } };
}

/** The games to play next: the rest of this week (any order, in parallel), or the next playoff game; none otherwise. */
export function pendingJobs(j: YearJob): GameJob[] {
  if (j.stage === 'season') return weekJobs(j.start.franchise, j.season).slice(j.week.length);
  if (j.stage === 'playoffs' && j.playoffs) return [j.playoffs.next];
  return [];
}

/**
 * Hand back results of `pendingJobs` (some or all; regular season in any order, playoffs in order). A complete week
 * is folded into the season.
 */
export function withResults(j: YearJob, results: readonly GameResult[]): YearJob {
  let cur = j;
  for (const res of results) {
    let r = res;
    if (cur.stage === 'season') {
      const slot = nextWeekGames(cur.season).findIndex((g) => g.home === res.home && g.away === res.away);
      ({ j: cur, r } = keepLog(cur, res, (cur.season.week + 1) * LOG_ORDER.week + slot));
      const week = [...cur.week, r];
      if (week.length < nextWeekGames(cur.season).length) { cur = { ...cur, week }; continue; }
      // The week's film goes to the staffs before the next week is played (a new context: workers get it again);
      // an adaptive league's staffs change their depth charts from it (`weekStep`, as `simYear` does).
      const step = weekStep(cur.start, cur.cfg), played = applyWeek(cur.start.franchise, cur.season, week), season = step ? step(played, cur.season) : played;
      cur = afterWeek({ ...cur, season, week: [], context: withFilm(cur.context, season) });
    } else if (cur.stage === 'playoffs' && cur.playoffs) {
      const { jobs, played, fed } = cur.playoffs;
      ({ j: cur, r } = keepLog(cur, res, LOG_ORDER.playoffs + played));
      const n = jobs.next(r);
      cur = n.done ? { ...cur, season: n.value, playoffs: null, stage: 'offseason' } : { ...cur, playoffs: { jobs, next: n.value, played: played + 1, fed: [...fed, r] } };
    } else throw new Error(`no game is due (${cur.stage})`);
  }
  return cur;
}

/**
 * The games due next and, in the playoffs, the other games of the same round, guessed ahead so a pool can play a round
 * at once (`pendingJobs` gives one playoff game at a time: each job is made from the games before it). The guess walks
 * the bracket again with a stand-in result for each game still to come (the home team wins, nobody is hurt): another
 * game of the round (the other conference's too: their rounds line up) has the same teams and seed whoever won, and
 * only its own two teams' injuries matter to it. A guessed game's result goes back only once `pendingJobs` gives a job
 * `sameGame` says it plays the same as; else the real job is played. `known`: games already played ahead (left out).
 * At most `max` jobs, the one due first. Regular season: `pendingJobs`.
 */
export function aheadJobs(j: YearJob, max = Infinity, known: readonly GameJob[] = []): GameJob[] {
  if (j.stage !== 'playoffs' || !j.playoffs) return pendingJobs(j);
  const { next, fed } = j.playoffs, f = j.start.franchise;
  const out = known.some((k) => sameGame(k, next, f)) ? [] : [next];
  // A second walk through the bracket (the generator in the job is stepped by `withResults` only).
  const g = playoffJobs(f, j.season, j.ruled);
  let n = g.next();
  for (const r of fed) { if (n.done) return out; n = g.next(r); }
  let job = n.done ? null : n.value;
  while (job && out.length < max) {
    n = g.next({ home: job.home, away: job.away, score: [1, 0], winner: job.home, overtime: false, plays: 0, box: emptyBox(), calls: [{ run: 0, pass: 0 }, { run: 0, pass: 0 }], tape: emptyTape(), injuries: [], snaps: {} });
    job = n.done ? null : n.value;
    if (job && job.week === next.week && !known.some((k) => sameGame(k, job!, f))) out.push(job);
  }
  return out;
}

/**
 * Two jobs that play the same game, result for result: the same teams, seed, rules, labels and playoff film, and the same injuries
 * for the players on those two teams' rosters (a game reads no one else's; `playJob` marks the rest and never looks).
 */
export function sameGame(a: GameJob, b: GameJob, f: LeagueWorld['franchise']): boolean {
  if (a.home !== b.home || a.away !== b.away || a.seed !== b.seed || a.season !== b.season || a.week !== b.week) return false;
  if (JSON.stringify(a.engine ?? null) !== JSON.stringify(b.engine ?? null)) return false;
  // What a person showed in the rounds before (a game played ahead of his went without it).
  if (a.shown !== b.shown && JSON.stringify(a.shown ?? null) !== JSON.stringify(b.shown ?? null)) return false;
  const ids = new Set<string>();
  for (const t of [a.home, a.away]) { const r = f.rosters[t]; if (r) for (const id of [...r.active, ...r.practice, ...r.reserve]) ids.add(id); }
  const mine = (list: GameJob['injuries']): string => JSON.stringify(list.filter((i) => ids.has(i.id)));
  return a.injuries === b.injuries || mine(a.injuries) === mine(b.injuries);
}

/** A game played ahead of its turn (`aheadJobs`), and its result. */
export interface AheadGame { job: GameJob; result: GameResult }

/**
 * Hand back games played ahead as they come due: while the game due next plays the same as one of them (`sameGame`),
 * its result goes in (`withResults`). The rest wait (or were guessed wrong: they are never used).
 */
export function withAhead(j: YearJob, ahead: readonly AheadGame[]): { j: YearJob; ahead: AheadGame[] } {
  let cur = j, left = [...ahead];
  for (let due = pendingJobs(cur)[0]; due && cur.stage === 'playoffs'; due = pendingJobs(cur)[0]) {
    const hit = left.find((a) => sameGame(a.job, due!, cur.start.franchise));
    if (!hit) break;
    left = left.filter((a) => a !== hit);
    cur = withResults(cur, [hit.result]);
  }
  return { j: cur, ahead: left };
}

/** The offseason, once the last game is in: the year's world. */
export function finishYear(j: YearJob): YearJob {
  if (j.stage !== 'offseason') return j;
  return { ...j, world: afterSeason(j.start, j.season, j.ruled, j.cfg, undefined, undefined, { ...(j.draft ? { draft: j.draft } : {}), ...(j.summer ? { summer: j.summer } : {}), ...(j.team ? { team: j.team } : {}) }), stage: 'done' };
}

/** One step on this thread: the next game, or the offseason. */
export function stepYear(j: YearJob): YearJob {
  const next = pendingJobs(j)[0];
  if (next) return withResults(j, [playJob(j.context, next)]);
  return finishYear(j);
}

/** Playoff games a season has: every team but the champion loses once. */
export function playoffGames(j: Pick<YearJob, 'start' | 'ruled'>): number {
  const confs = j.start.franchise.league.conferences.length || 1, teams = j.start.franchise.league.teams.length;
  return Math.max(0, Math.min(j.ruled.playoffs.perConference, Math.floor(teams / confs)) * confs - 1);
}

/**
 * How far along the year is (0–1). Each regular-season week counts one (its games in step), the postseason one per
 * round's worth of games (a week each), the offseason one. `extra`: games finished but not yet handed back.
 */
export function yearProgress(j: YearJob, extra = 0): { share: number; week: number; weeks: number; stage: YearStage } {
  const weeks = j.season.schedule.weeks, rounds = Math.max(1, j.season.rounds), total = weeks + rounds + 1;
  const done = j.stage === 'season' ? j.season.week + (j.week.length + extra) / Math.max(1, nextWeekGames(j.season).length)
    : j.stage === 'playoffs' ? weeks + (rounds * ((j.playoffs?.played ?? 0) + extra)) / Math.max(1, playoffGames(j))
      : j.stage === 'offseason' ? weeks + rounds : total;
  return { share: Math.min(1, done / total), week: Math.min(weeks, j.season.week + 1), weeks, stage: j.stage };
}

/**
 * The teams split into `n` shares for working out the offseason's practice ahead (`practiceAhead`, one share per
 * worker), balanced by how many ideas each staff will practice (its curiosity): the busiest staffs first, each to the
 * share with the least so far. Empty shares are dropped; none when the league isn't adaptive.
 */
export function practiceShares(j: Pick<YearJob, 'start'>, n: number, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): TeamId[][] {
  const a = adaptInUse(j.start);
  if (!a || n < 1) return [];
  const work = j.start.franchise.league.teams.map((t, i) => ({ id: t.id, i, w: 1 + acfg.invent.maxIdeas * (a.staffs[t.id]?.style.curiosity ?? 1) }));
  work.sort((x, y) => y.w - x.w || x.i - y.i);
  const shares = Array.from({ length: n }, () => ({ teams: [] as TeamId[], w: 0 }));
  for (const t of work) {
    let best = shares[0]!;
    for (const s of shares) if (s.w < best.w) best = s;
    best.teams.push(t.id);
    best.w += t.w;
  }
  return shares.map((s) => s.teams).filter((t) => t.length > 0);
}

/**
 * The offseason's work shared out over `n` threads, each with its own `summerBench` (./world.ts): hands `ask` a task for
 * whichever is free, and gives back every entry the last step looks up. The matrix goes first, since what it tries next
 * depends on what came back; then each staff's ideas on their own, the busiest staffs first, so no thread is left waiting
 * for one that drew the long end.
 */
export async function shareSummer(j: Pick<YearJob, 'start'>, n: number, ask: (task: SummerTask) => Promise<SummerPiece>): Promise<[string, number][]> {
  const config = newLearning(j.start.franchise), out: [string, number][] = [];
  if (!j.start.adapt) return out;
  if (config?.matrix.enabled) {
    let fresh = (await Promise.all(Array.from({ length: n }, (_, k) => ask({ look: [k, n] })))).flatMap((r) => r.entries);
    // Everything known goes with each question: any thread may be the one to answer it.
    for (;;) {
      out.push(...fresh);
      const { wanted = [] } = await ask({ next: out });
      if (!wanted.length) break;
      const size = Math.ceil(wanted.length / n);
      fresh = (await Promise.all(Array.from({ length: Math.ceil(wanted.length / size) }, (_, k) => ask({ tries: wanted.slice(k * size, (k + 1) * size) })))).flatMap((r) => r.entries);
    }
  }
  const ideas = (await Promise.all(practiceShares(j, j.start.franchise.league.teams.length).map((teams) => ask({ teams })))).flatMap((r) => r.entries);
  return [...out, ...ideas];
}
