/**
 * Sim seasons without freezing the page. With workers (pool.ts) each week's games play in parallel off the main
 * thread and the offseason runs in a worker too; the page only folds results in (src/league/runner.ts). Without them
 * (or if one fails) the year carries on here in steps, one game per step, giving the page the thread back between
 * steps. Either way the same world comes out. Each finished season goes to `onSeason` (the hub saves it) before the
 * next starts, so stopping, closing the tab or a crash loses at most the season in progress.
 */
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, franchiseOf, packWarehouse, pendingJobs, snapshotOf, startYear, stepYear, withResults, worldOf, yearLog, yearProgress, type LeagueSimConfig, type PackedWarehouse, type SeasonSnapshot, type YearJob, type YearStage } from '../../league';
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
  /** Stop at the next step: the season in progress is dropped, finished ones are kept. */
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

export interface SimOptions {
  /** Workers to use (default: `poolSize` of the device's cores); 0 = main thread only. */
  workers?: number;
  /** Make the pool (tests: a stand-in). */
  pool?: (size: number) => SimPool | null;
  /** League settings (tests: a small league). */
  config?: LeagueSimConfig;
  /**
   * Keep every game's play log: each finished season's rows and the snapshot it can be re-simmed from go here
   * (awaited, before `onSeason`). The seasons come out the same with or without it.
   */
  log?: (season: { snapshot: SeasonSnapshot; rows: PackedWarehouse }) => Promise<void>;
}

/** Context keys a year may use (one per week of film, the playoffs included): keys never repeat across years. */
const CONTEXTS_PER_YEAR = 1000;

const nextTask = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/** Sim `seasons` years from `state`. `onProgress` after every step; `onSeason` (awaited) after each season. */
export function simSeasons(state: FranchiseState, seasons: number, onProgress: (p: SimProgress) => void, onSeason: (next: FranchiseState) => Promise<void>, o: SimOptions = {}): SimRun {
  let stopped = false, running = true;
  const user = state.userTeamId;
  const size = o.workers ?? (SIM_UI.workers ? poolSize(typeof navigator === 'undefined' ? undefined : navigator.hardwareConcurrency) : 0);
  let pool: SimPool | null = size > 0 ? (o.pool ?? openPool)(size) : null;
  const done = (async () => {
    const t0 = performance.now();
    let cur = state, played = 0, steps = 0;
    const report = (n: number, j: YearJob, extra = 0): void => {
      steps++;
      const p = yearProgress(j, extra), share = (n + p.share) / seasons, spent = (performance.now() - t0) / 1000;
      onProgress({ season: n + 1, seasons, year: j.season.year, stage: p.stage, week: p.week, weeks: p.weeks, share, secondsLeft: steps >= SIM_UI.etaAfterSteps && share > 0 ? (spent / share) * (1 - share) : null });
    };
    /** The year in workers, as far as they get: the year unchanged past the last thing they finished. */
    const inWorkers = async (n: number, p: SimPool, start: YearJob): Promise<YearJob> => {
      let j = start, sent: YearJob['context'] | null = null, key = n * CONTEXTS_PER_YEAR - 1;
      for (let jobs = pendingJobs(j); jobs.length && !stopped; jobs = pendingJobs(j)) {
        // The context changes once a week (the season's film): send it again whenever it has.
        if (j.context !== sent) { sent = j.context; p.setContext(++key, sent); }
        const at = j;
        const results = await p.play(key, jobs, (k) => { if (!stopped) report(n, at, k); });
        if (stopped) return j;
        j = withResults(j, results);
      }
      if (stopped || j.stage !== 'offseason') return j;
      const world = await p.offseason(j);
      return { ...j, world, stage: 'done' };
    };
    try {
      for (let n = 0; n < seasons; n++) {
        const cfg = o.config ?? DEFAULT_LEAGUE_SIM_CONFIG, w = worldOf(cur);
        let j = startYear(w, cfg, { log: !!o.log });
        if (pool) {
          try { j = await inWorkers(n, pool, j); } catch (e) {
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
          j = pendingJobs(j).length ? stepYear(j) : finishYear(j);
          report(n, j);
        }
        if (o.log) {
          // A store that fails (full, private mode) loses the rows, never the season.
          try { await o.log({ snapshot: snapshotOf(w, cfg), rows: packWarehouse(yearLog(j)!) }); } catch (e) { console.warn('Play log not stored.', e); }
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
  // Stopping drops the season in progress at once: the workers are stopped mid-game.
  return { stop: () => { stopped = true; pool?.close(); }, get running() { return running; }, done };
}

/** "about 12 min left", "under a minute left". */
export function timeLeftWords(s: number | null): string {
  if (s === null) return 'Working out how long…';
  if (s < 60) return 'Under a minute left';
  const m = Math.round(s / 60);
  return m < 90 ? `About ${m} min left` : `About ${Math.round((m / 60) * 10) / 10} hours left`;
}
