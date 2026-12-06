/**
 * Sim seasons without freezing the page. With workers (pool.ts) each week's games play in parallel off the main
 * thread and the offseason runs in a worker too; the page only folds results in (src/league/runner.ts). Without them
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
  aheadJobs, checkOf, checkpointOf, DEFAULT_LEAGUE_SIM_CONFIG, DEFAULT_SNAPSHOT_POLICY, digestOfParts, finishYear, franchiseOf, partsToLogs, pendingJobs, resumeYear, snapshotOf,
  gradePeopleOf, startYear, stepYear, usableCheckpoint, wantsSnapshot, weekLog, withAhead, withCheckpoint, withResults, yearInfo, yearProgress, yearWorld,
  type AheadGame, type LeagueDigestState, type LeagueSimConfig, type SeasonDigest, type SeasonSnapshot, type SnapshotPolicy, type WeekPart, type YearJob, type YearStage,
} from '../../league';
import type { FranchiseState } from '../../franchise';
import { openPool, poolSize, type SimPool } from './pool';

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
}

export interface SimRun {
  /** Stop at the next step: the week in progress is dropped (with `onWeek`, finished weeks are kept). */
  stop(): void;
  readonly running: boolean;
  /** Settles when the run ends (stopped, finished or failed). */
  done: Promise<{ seasons: number; stopped: boolean; error?: string }>;
}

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
}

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
    let cur = state, played = 0, steps = 0, lastSnap: number | null = null;
    if (sink) try { lastSnap = await sink.lastSnapshot(); } catch { lastSnap = null; }
    const report = (n: number, j: YearJob, extra = 0): void => {
      steps++;
      const p = yearProgress(j, extra), share = (n + p.share) / seasons, spent = (performance.now() - t0) / 1000;
      onProgress({ season: n + 1, seasons, year: j.season.year, stage: p.stage, week: p.week, weeks: p.weeks, share, secondsLeft: steps >= SIM_UI.etaAfterSteps && share > 0 ? (spent / share) * (1 - share) : null });
    };
    /** A week just ended: its part to the store, the year in progress to the save. */
    const weekEnded = async (j: YearJob, base: FranchiseState, check: number | null): Promise<void> => {
      if (sink) { const p = weekLog(j, j.season.week); if (p) await safely('a week', () => sink.week(j.season.year, { week: j.season.week, log: p.log, rows: p.rows ?? [] })); }
      if (o.onWeek && check !== null) { const cp = checkpointOf(j, check); if (cp) await o.onWeek(withCheckpoint(base, cp)); }
    };
    /** The year in workers, as far as they get: the year unchanged past the last thing they finished. */
    const inWorkers = async (n: number, p: SimPool, start: YearJob, base: FranchiseState, check: number | null): Promise<YearJob> => {
      let j = start, sent: YearJob['context'] | null = null, key = n * CONTEXTS_PER_YEAR - 1;
      // Playoff games played ahead of their turn (a round at once: `aheadJobs`), handed back when they come due.
      let ahead: AheadGame[] = [];
      const fold = (): void => { ({ j, ahead } = withAhead(j, ahead)); };
      for (let jobs = aheadJobs(j, p.size); jobs.length && !stopped; fold(), jobs = aheadJobs(j, p.size, ahead.map((a) => a.job))) {
        // The context changes once a week (the season's film): send it again whenever it has.
        if (j.context !== sent) { sent = j.context; p.setContext(++key, sent); }
        const at = j;
        const results = await p.play(key, jobs, (k) => { if (!stopped) report(n, at, k); });
        if (stopped) return j;
        if (j.stage === 'playoffs') ahead.push(...jobs.map((job, i) => ({ job, result: results[i]! })));
        else j = withResults(j, results);
        if (j.season.week !== at.season.week) await weekEnded(j, base, check);
      }
      if (stopped || j.stage !== 'offseason') return j;
      const world = await p.offseason(j);
      return { ...j, world, stage: 'done' };
    };
    try {
      for (let n = 0; n < seasons; n++) {
        const cfg = o.config ?? DEFAULT_LEAGUE_SIM_CONFIG;
        const base = withCheckpoint(cur, null), w = yearWorld(cur), year = w.franchise.clock.year;
        const check = o.onWeek ? checkOf(w) : null;
        // A year stopped part-way picks up from its last finished week (with every week's log, or it starts over).
        let cp = n === 0 ? usableCheckpoint(cur, w) : null, parts: WeekPart[] = [];
        if (cp && sink) {
          try { parts = await sink.parts(year); } catch { parts = []; }
          if (new Set(parts.map((p) => p.week)).size < cp.week) cp = null;
        }
        if (sink && !cp && wantsSnapshot(year, n === 0, lastSnap, o.policy ?? DEFAULT_SNAPSHOT_POLICY)) {
          await safely('a snapshot', () => sink.snapshot(snapshotOf(w, cfg, user)));
          lastSnap = year;
        }
        let j = cp ? resumeYear(w, cfg, cp.season, { log: !!sink, logs: partsToLogs(parts.filter((p) => p.week <= cp!.week)) }) : startYear(w, cfg, { log: !!sink });
        if (pool) {
          try { j = await inWorkers(n, pool, j, base, check); } catch (e) {
            if (stopped) return { seasons: played, stopped: true };
            // A worker failed: the rest of the run goes on here (the year resumes where the workers left it).
            console.warn('League sim workers failed; carrying on on the main thread.', e);
            pool.close(); pool = null;
          }
          if (stopped) return { seasons: played, stopped: true };
          report(n, j);
        }
        while (j.stage !== 'done') {
          await nextTask();
          if (stopped) return { seasons: played, stopped: true };
          const week = j.season.week;
          j = pendingJobs(j).length ? stepYear(j) : finishYear(j);
          if (j.season.week !== week && j.stage !== 'done') await weekEnded(j, base, check);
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
        cur = franchiseOf(j.world!, user);
        played++;
        await onSeason(cur);
      }
      return { seasons: played, stopped: false };
    } catch (e) {
      return { seasons: played, stopped: true, error: (e as Error).message };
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
