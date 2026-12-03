/**
 * Sim seasons without freezing the page: the year runs in steps (src/league/runner.ts: one game per step), and the
 * page gets the main thread back between steps. Each finished season goes to `onSeason` (the hub saves it) before
 * the next starts, so stopping, closing the tab or a crash loses at most the season in progress.
 */
import { franchiseOf, startYear, stepYear, worldOf, yearProgress, type YearStage } from '../../league';
import type { FranchiseState } from '../../franchise';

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
};

const nextTask = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/** Sim `seasons` years from `state`. `onProgress` after every step; `onSeason` (awaited) after each season. */
export function simSeasons(state: FranchiseState, seasons: number, onProgress: (p: SimProgress) => void, onSeason: (next: FranchiseState) => Promise<void>): SimRun {
  let stopped = false, running = true;
  const user = state.userTeamId;
  const done = (async () => {
    const t0 = performance.now();
    let cur = state, played = 0, steps = 0;
    try {
      for (let n = 0; n < seasons; n++) {
        let j = startYear(worldOf(cur));
        while (j.stage !== 'done') {
          await nextTask();
          if (stopped) return { seasons: played, stopped: true };
          j = stepYear(j);
          steps++;
          const p = yearProgress(j), share = (n + p.share) / seasons, spent = (performance.now() - t0) / 1000;
          onProgress({ season: n + 1, seasons, year: j.season.year, stage: p.stage, week: p.week, weeks: p.weeks, share, secondsLeft: steps >= SIM_UI.etaAfterSteps && share > 0 ? (spent / share) * (1 - share) : null });
        }
        cur = franchiseOf(j.world!, user);
        played++;
        await onSeason(cur);
      }
      return { seasons: played, stopped: false };
    } catch (e) {
      return { seasons: played, stopped: true, error: (e as Error).message };
    } finally { running = false; }
  })();
  return { stop: () => { stopped = true; }, get running() { return running; }, done };
}

/** "about 12 min left", "under a minute left". */
export function timeLeftWords(s: number | null): string {
  if (s === null) return 'Working out how long…';
  if (s < 60) return 'Under a minute left';
  const m = Math.round(s / 60);
  return m < 90 ? `About ${m} min left` : `About ${Math.round((m / 60) * 10) / 10} hours left`;
}
