/**
 * Sim seasons without freezing the page. With workers (pool.ts) each week's games play in parallel off the main
 * thread, as do the practice games a first season under a rulebook starts with, and the offseason runs in a worker too; the page only folds results in (src/league/runner.ts). Without them
 * (or if one fails) the year carries on here in steps, one game per step, giving the page the thread back between
 * steps. Either way the same world comes out. Each finished season goes to `onSeason` (the hub saves it) before the
 * next starts; with `onWeek`, the year in progress is saved after every week too (a checkpoint, src/league/store/
 * rewind.ts), so stopping, closing the tab or the phone putting the page to sleep loses at most the week in progress,
 * and the next run picks the year up where it stopped.
 *
 * With a `sink` (the plays store, src/client/plays/seasons.ts) every game's play log is kept: a snapshot as each season
 * begins (`snapshotEvery`), each finished week's log (so a resumed year has every row), and the season's digest when it
 * ends (rows, index, rollup, kept plays, player lines; built in a worker when there are workers).
 */
import {
  aheadJobs, checkOf, checkpointOf, DEFAULT_LEAGUE_SIM_CONFIG, DEFAULT_SNAPSHOT_POLICY, digestOfParts, finishYear, franchiseOf, gradePeopleOf, partsToLogs, pauseCheckpoint, pendingJobs, playJob, playoffsLog, PLAYOFF_WEEK, resumeYear, snapshotOf,
  bracketAhead, checkpointIn, startYear, usableCheckpoint, wantsSnapshot, weekLog, withAhead, withCheckpoint, withResults, yearInfo, yearProgress, yearWorld,
  gameCheckOf, withShortYear, withWriter, withYearRecord, orWithout, writerOn, type AheadGame, type LeagueDigestState, type LeagueSimConfig, type SeasonDigest, type SeasonSnapshot, type SnapshotPolicy, type WeekPart, type YearJob, type YearKeep, type YearStage,
} from '../../league';
import type { FranchiseState } from '../../franchise';
import { carryYear } from '../../league/store/rewind';
import { openPool, poolSize, type SimPool } from './pool';
import { learnRules } from './learn';
import type { EpLearning } from '../../league/ep_bootstrap';
import { feedPlayed, heldJob, playedFor, playedOf, resultOf, seasonDraftOf, stopHere, summerForRun, summerReady, weekResults, type PlayedGame, type SeasonStop, type StopWhy } from '../../league/myseason';

export interface SimProgress {
  /** 1-based season of the run, and the run's length. */
  season: number;
  seasons: number;
  year: number;
  stage: YearStage;
  week: number;
  weeks: number;
  /** Share of the whole run done (0–1). */
  share: number;
  /** Seconds left, once there's enough to go on (null before). */
  secondsLeft: number | null;
  /**
   * Set while the year's first step runs instead of a game: the practice games a league's first season under a
   * rulebook learns its expected points from (./learn.ts). `stage` is 'season' and `week` 0 then.
   */
  learning?: EpLearning;
}

export interface SimRun {
  /** Stop at the next step: the week in progress is dropped (with `onWeek`, finished weeks are kept). */
  stop(): void;
  readonly running: boolean;
  /** Settles when the run ends (stopped, finished or failed). */
  done: Promise<SimResult>;
}

/** How a run ended: seasons finished, stopped (by the user, or an error), or paused where its `stop` said. */
export interface SimResult { seasons: number; stopped: boolean; error?: string; paused?: StopWhy }

export const SIM_UI = {
  /** Steps before the time left is shown (the first games include warm-up). */
  etaAfterSteps: 4,
  /** Run games in workers when the browser can (off: always on the main thread). */
  workers: true,
};

/** Where a run's play log goes (the plays store). Every call is awaited; a sink that throws loses the log, never the season. */
export interface SimSink {
  /** The league's warehouse state before the next season (names, what earlier seasons had). */
  state(): Promise<LeagueDigestState>;
  /** The last season with a snapshot (null: none). */
  lastSnapshot(): Promise<number | null>;
  /** A season begins: its snapshot. */
  snapshot(s: SeasonSnapshot): Promise<void>;
  /** A regular-season week ended: its log and player rows. */
  week(year: number, part: WeekPart): Promise<void>;
  /** The weeks stored for a year in progress. */
  parts(year: number): Promise<WeekPart[]>;
  /** A season ended: what the store keeps of it (its weeks' parts can go). */
  season(d: SeasonDigest): Promise<void>;
}

export interface SimOptions {
  /** Workers to use (default: `poolSize` of the device's cores); 0 = main thread only. */
  workers?: number;
  /** Make the pool (tests: a stand-in). */
  pool?: (size: number) => SimPool | null;
  /** League settings (tests: a small league). */
  config?: LeagueSimConfig;
  /** Keep every game's play log here. The seasons come out the same with or without it. */
  sink?: SimSink;
  /** When seasons get a snapshot. */
  policy?: SnapshotPolicy;
  /** After every finished week: the franchise with the year in progress in it (the hub saves it). */
  onWeek?: (state: FranchiseState) => Promise<void>;
  /**
   * After a first season under a rulebook has learned its expected points (./learn.ts), before any week: the
   * franchise with that start in it (the hub saves it, so no later open plays the practice games again). Its own
   * hook: no week has finished, so it is not an `onWeek` (a host that counts weeks there counted one too many).
   * Without it the start is kept all the same from the first finished week's save on.
   */
  onLearned?: (state: FranchiseState) => Promise<void>;
  /**
   * Where to stop in the first season (the person's season loop, src/league/myseason/stop.ts): the year is saved as
   * it stands (`onWeek`) and the run ends `paused`. The person's played games (`extra.seasonPlayed`) and draft room
   * picks (`extra.seasonDraft`) and his word on the summer (`extra.seasonSummer`) are used whether or not a run has a stop.
   */
  stop?: SeasonStop;
}

/** The person's side of a year: his played games, the games the run waits for him on, and where it stops. */
interface Mine {
  played: Readonly<Record<string, PlayedGame>>;
  held: (job: Parameters<typeof heldJob>[1]) => boolean;
  pauseAt: (j: YearJob) => StopWhy | null;
}

/** What a year's checkpoints are stamped with: the world now, and what they carry on (`YearKeep`). */
interface Mark { check: number; keep: YearKeep }

/** Context keys a year may use (one per week of film, the playoffs included): keys never repeat across years. */
const CONTEXTS_PER_YEAR = 1000;

const nextTask = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/** Sim `seasons` years from `state`. `onProgress` after every step; `onSeason` (awaited) after each season. */
export function simSeasons(state: FranchiseState, seasons: number, onProgress: (p: SimProgress) => void, onSeason: (next: FranchiseState) => Promise<void>, o: SimOptions = {}): SimRun {
  let stopped = false, running = true;
  const user = state.userTeamId, sink = o.sink;
  const size = o.workers ?? (SIM_UI.workers ? poolSize(typeof navigator === 'undefined' ? undefined : navigator.hardwareConcurrency) : 0);
  let pool: SimPool | null = size > 0 ? (o.pool ?? openPool)(size) : null;
  const safely = async (what: string, f: () => Promise<void>): Promise<void> => { try { await f(); } catch (e) { console.warn(`Play log: ${what} not stored.`, e); } };
  const done = (async () => {
    const t0 = performance.now();
    let cur = state, finished = 0, steps = 0, lastSnap: number | null = null;
    if (sink) try { lastSnap = await sink.lastSnapshot(); } catch { lastSnap = null; }
    const report = (n: number, j: YearJob, extra = 0): void => {
      steps++;
      const p = yearProgress(j, extra), share = (n + p.share) / seasons, spent = (performance.now() - t0) / 1000;
      onProgress({ season: n + 1, seasons, year: j.season.year, stage: p.stage, week: p.week, weeks: p.weeks, share, secondsLeft: steps >= SIM_UI.etaAfterSteps && share > 0 ? (spent / share) * (1 - share) : null });
    };
    /** A week just ended: its part to the store, the year in progress to the save. */
    const weekEnded = async (j: YearJob, base: FranchiseState, mark: Mark | null): Promise<void> => {
      if (sink) { const p = weekLog(j, j.season.week); if (p) await safely('a week', () => sink.week(j.season.year, { week: j.season.week, log: p.log, rows: p.rows ?? [] })); }
      if (o.onWeek && mark) { const cp = checkpointOf(j, mark.check, mark.keep); if (cp) await o.onWeek(withCheckpoint(base, cp)); }
    };
    /**
     * The year in workers, as far as they get: the year unchanged past the last thing they finished, and why it
     * paused (the run's stop), if it did. The person's own games never go to a worker: a game he played comes from
     * him, and one the run stops at waits for him.
     */
    const inWorkers = async (n: number, p: SimPool, start: YearJob, base: FranchiseState, mark: Mark | null, my: Mine, kept: AheadGame[]): Promise<{ j: YearJob; why: StopWhy | null }> => {
      let j = start, sent: YearJob['context'] | null = null, key = n * CONTEXTS_PER_YEAR - 1;
      // Playoff games played ahead of their turn (a round at once: `aheadJobs`), handed back when they come due; and
      // those a paused year kept (never played again).
      let ahead: AheadGame[] = [...kept];
      for (;;) {
        if (stopped) return { j, why: null };
        ({ j, ahead } = withAhead(j, ahead));
        const fed = j.season.week;
        j = feedPlayed(j, my.played);
        if (j.season.week !== fed) await weekEnded(j, base, mark);
        const why = my.pauseAt(j);
        if (why) return { j, why };
        const jobs = aheadJobs(j, p.size, ahead.map((a) => a.job));
        const send = jobs.filter((job) => !playedFor(my.played, job) && !my.held(job));
        if (!send.length) break;
        // The context changes once a week (the season's film): send it again whenever it has.
        if (j.context !== sent) { sent = j.context; p.setContext(++key, sent); }
        const at = j;
        const results = await p.play(key, send, (k) => { if (!stopped) report(n, at, k); });
        if (stopped) return { j, why: null };
        if (j.stage === 'playoffs') ahead.push(...send.map((job, i) => ({ job, result: results[i]! })));
        else j = withResults(j, weekResults(jobs, my.played, results));
        if (j.season.week !== at.season.week) await weekEnded(j, base, mark);
      }
      if (stopped || j.stage !== 'offseason') return { j, why: null };
      const why = my.pauseAt(j);
      if (why) return { j, why };
      const world = await p.offseason(j);
      return { j: { ...j, world, stage: 'done' }, why: null };
    };
    try {
      for (let n = 0; n < seasons; n++) {
        const cfg = o.config ?? DEFAULT_LEAGUE_SIM_CONFIG;
        // Games already played are never played again: a file changed since its last saved week (a depth chart, a
        // trade, a rule) carries its year on from the next game (`carryYear`).
        // One expected-points source (./learn.ts): a first season under a rulebook learns it first, a practice game at
        // a time, and the file is saved with it before the year is built (so no later open runs them again).
        {
          const from = cur, at = n;
          const learn = (): Promise<FranchiseState> => learnRules(from, cfg, (l) => onProgress({ season: at + 1, seasons, year: from.clock.year, stage: 'season', week: 0, weeks: cfg.calendar.regularSeasonWeeks, share: at / seasons, secondsLeft: null, learning: l }), () => stopped, pool);
          let learned: FranchiseState;
          try { learned = await learn(); } catch (e) {
            if (stopped) return { seasons: finished, stopped: true };
            if (!pool) throw e;
            // A worker failed: the practice games start over here, and the rest of the run stays here.
            console.warn('League sim workers failed; carrying on on the main thread.', e);
            pool.close(); pool = null;
            learned = await learn();
          }
          if (stopped) return { seasons: finished, stopped: true };
          if (learned !== from) { cur = learned; if (o.onLearned) await o.onLearned(cur); }
        }
        // The writer covers the team that is the person's now (nothing with his switch off).
        cur = orWithout(cur, () => withWriter(cur, writerOn(cfg)));
        if (n === 0) cur = carryYear(cur);
        const base = withCheckpoint(cur, null), w = yearWorld(cur), year = w.franchise.clock.year;
        const now = o.onWeek || sink ? checkOf(w) : null, game = now !== null ? gameCheckOf(w) : null;
        // The game check of the world as the year began (`YearCheckpoint.from`), kept only while nothing a game reads
        // changed in the year (`carryYear` drops it at the first such edit, for good). `exact`: never changed, so its
        // weeks may be played again.
        const prior = n === 0 ? checkpointIn(cur) : null, inYear = prior && prior.year === year ? prior : null;
        const from = inYear ? inYear.from ?? null : game, exact = from !== null && from === game;
        // For the season's record (`carryYear` above has already dropped `from` for any edit): its games changed (an
        // edit while games were still to play, or a game the person played himself; `PLAYED_KEY` is outside the
        // world `from` checks), and its offseason changed (any edit at all). His own draft picks aren't counted: picks
        // the room left to the AI are the sim's own, and a season must stamp the same however it was paused.
        const edited = inYear !== null && inYear.from === undefined;
        const changed = (edited && !inYear?.afterGames) || Object.keys(playedOf(cur, year)).length > 0;
        // The rules' stretches on record (a save from before them: from its next week; a new year: none yet, all of it
        // under its starting rules).
        const eras = inYear ? inYear.eras ?? [{ week: inYear.week + 1, rules: w.rules }] : undefined;
        const keep: YearKeep = { ...(from !== null ? { from } : {}), ...(eras ? { eras } : {}), ...(inYear?.afterGames ? { afterGames: true as const } : {}) };
        const mark: Mark | null = o.onWeek && now !== null ? { check: now, keep } : null;
        // The person's own games this year (src/league/myseason): each replaces only its game's result.
        const played = playedOf(cur, year), picks = seasonDraftOf(cur, year), stop = !o.stop?.summers ? (n === 0 ? o.stop : undefined) : o.stop.staffYear === year ? undefined : { year, team: o.stop.team, draft: true, summers: true };
        // His summer: a run that stops for it goes on once every question is answered; one that doesn't leaves the rest to his staff.
        const summer = summerForRun(cur, year), ready = summerReady(cur, year);
        const held = (job: Parameters<typeof heldJob>[1]): boolean => heldJob(stop, job, played);
        // A year stopped part-way picks up from its last finished week. With a week's log missing from the store, an
        // unchanged file plays the year again from week 1 (the same games: the logs come back); a changed one keeps
        // its games and goes on without the missing logs (replaying would change results already recorded).
        let cp = n === 0 ? usableCheckpoint(cur, w) : null, parts: WeekPart[] = [];
        if (cp && sink) {
          try { parts = await sink.parts(year); } catch { parts = []; }
          if (exact && new Set(parts.filter((p) => p.week <= cp!.week).map((p) => p.week)).size < cp.week) cp = null;
        }
        if (sink && !cp && wantsSnapshot(year, n === 0, lastSnap, o.policy ?? DEFAULT_SNAPSHOT_POLICY)) {
          await safely('a snapshot', () => sink.snapshot(snapshotOf(w, cfg, user)));
          lastSnap = year;
        }
        const over = cp?.season.champion !== null && cp?.season.champion !== undefined;
        let j = cp ? resumeYear(w, cfg, cp.season, { log: !!sink, logs: partsToLogs(parts.filter((p) => p.week <= cp!.week || (over && p.week === PLAYOFF_WEEK))) }) : startYear(w, cfg, { log: !!sink });
        if (picks?.picks.length) j = { ...j, draft: picks.picks };
        if (summer) j = { ...j, summer };
        if (user) j = { ...j, team: user };
        // Playoff games a paused year already played, kept as played when the file changed since (an unchanged one
        // plays them again: the same games).
        let kept: AheadGame[] = cp?.bracket?.results && !exact ? bracketAhead(j, cp.bracket.results) : [];
        /** Stop here? The year is saved as it stands (the playoffs' logs too, once the season is over). */
        const pauseAt = (y: YearJob): StopWhy | null => stopHere(y, stop, played, ready.done, ready.waits);
        const pause = async (y: YearJob, why: StopWhy): Promise<SimResult> => {
          if (sink && y.stage === 'offseason') { const p = playoffsLog(y); if (p) await safely('the playoffs', () => sink.week(year, { week: PLAYOFF_WEEK, log: p.log, rows: p.rows ?? [] })); }
          if (o.onWeek && mark) { const c = pauseCheckpoint(y, mark.check, mark.keep); if (c) await o.onWeek(withCheckpoint(base, c)); }
          return { seasons: finished, stopped: false, paused: why };
        };
        const my: Mine = { played, held, pauseAt };
        if (pool) {
          try {
            const r = await inWorkers(n, pool, j, base, mark, my, kept);
            kept = [];
            j = r.j;
            if (r.why && !stopped) return await pause(j, r.why);
          } catch (e) {
            if (stopped) return { seasons: finished, stopped: true };
            // A worker failed: the rest of the run goes on here (the year resumes where the workers left it).
            console.warn('League sim workers failed; carrying on on the main thread.', e);
            pool.close(); pool = null;
          }
          if (stopped) return { seasons: finished, stopped: true };
          report(n, j);
        }
        while (j.stage !== 'done') {
          await nextTask();
          if (stopped) return { seasons: finished, stopped: true };
          ({ j, ahead: kept } = withAhead(j, kept));
          const why = pauseAt(j);
          if (why) return await pause(j, why);
          const week = j.season.week, next = pendingJobs(j)[0];
          // One game (the person's own when he played it), or the offseason.
          if (next) { const g = playedFor(played, next); j = withResults(j, [g ? resultOf(g) : playJob(j.context, next)]); }
          else j = finishYear(j);
          if (j.season.week !== week && j.stage !== 'done') await weekEnded(j, base, mark);
          report(n, j);
        }
        if (sink) {
          const m = { parts: j.logs ?? [], season: year, rules: w.rules, info: yearInfo(j), people: gradePeopleOf(j.world ?? w, user) };
          await safely('the season', async () => {
            const st = await sink.state();
            let d: SeasonDigest | null = null;
            if (pool) try { d = await pool.digest({ ...m, state: st }); } catch { d = null; }
            await sink.season(d ?? digestOfParts({ ...m, state: st }));
          });
        }
        // The season's record keeps the rules each stretch of it was played under, when they changed during it, and
        // whether anything changed while it was played or after (above), exactly, for Make again.
        cur = franchiseOf(withYearRecord(j.world!, year, { eras, changed, afterGames: edited }), user);
        // Years simmed in one go get shorter chapters in the writer's book (a year already under way was lived through).
        if (seasons > 1 && !inYear) cur = orWithout(cur, () => withShortYear(cur, year));
        finished++;
        await onSeason(cur);
      }
      return { seasons: finished, stopped: false };
    } catch (e) {
      return { seasons: finished, stopped: true, error: (e as Error).message };
    } finally { running = false; pool?.close(); }
  })();
  // Stopping drops the week in progress at once: the workers are stopped mid-game.
  return { stop: () => { stopped = true; pool?.close(); }, get running() { return running; }, done };
}

/** "about 12 min left", "under a minute left". */
export function timeLeftWords(s: number | null): string {
  if (s === null) return 'Working out how long…';
  if (s < 60) return 'Under a minute left';
  const m = Math.round(s / 60);
  return m < 90 ? `About ${m} min left` : `About ${Math.round((m / 60) * 10) / 10} hours left`;
}
