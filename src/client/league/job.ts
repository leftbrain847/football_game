/**
 * The league sim as an app-level job: started from the League section, owned by nobody's screen. It keeps going while
 * the user is anywhere else in the app (the hub, the roster, Explore, a quick game), saves after every week through
 * its host (the hub that started it) and posts what it's doing to whoever listens: the shell's chip, the League
 * section's panel, a toast when it ends (job_app.ts wires those; this file has no DOM, so it's tested as is).
 *
 * A run is "sim until the league has `until` seasons of history". It plays in legs (simSeasons, sim.ts); a leg that
 * is stopped by the job itself (back from the background, a stall) is followed by a new one from the franchise as
 * the host has it now: the year in progress resumes from its last saved week (resumeYear), so the league comes out
 * the same, bit for bit, however many times a run is picked up (test/client/sim_job.test.ts).
 *
 * Browsers pause hidden pages (iOS suspends them, and may kill their workers; Chrome throttles and freezes background
 * tabs). The job is told when the page hides and shows: if it made no progress while hidden it was paused; on return
 * it waits a moment for the run to carry on by itself and otherwise starts a new leg from the last saved week. Either
 * way it says so once. A run whose page was closed or killed is written down (`PendingRun`) and picked up when its
 * franchise opens again.
 */
import { leagueOf } from '../../league/saved';
import type { FranchiseState } from '../../franchise';
import type { SimOptions, SimProgress, SimResult, SimRun } from './sim';
import type { SeasonStop, StopWhy } from '../../league/myseason';

export const SIM_JOB = {
  /** Hidden at least this long with no progress: the run was paused in the background. */
  minHiddenMs: 2_000,
  /**
   * Progress that only came in this close to the page showing again doesn't count as running in the background: a
   * frozen page gets its workers' queued answers all at once as it wakes.
   */
  burstMs: 1_500,
  /** Back from a pause: wait this long for the run to carry on by itself before starting it again from the last saved week. */
  resumeCheckMs: 4_000,
  /** Showing, running, and nothing for this long: start again from the last saved week (a worker the OS dropped). */
  stallMs: 120_000,
  /** How often the job looks (job_app.ts's timer). */
  tickMs: 1_000,
  /** Runs at least this many seasons long offer to keep the screen on. */
  wakeOfferSeasons: 2,
  /** Where an unfinished run is written down (picked up when its franchise opens again). */
  pendingKey: 'football-game.leaguesim.v1',
  /** Where the end of a run that stopped for a summer is kept, until its next run starts (a league's own key after this). */
  owedKey: 'football-game.leaguesim.owed.v1.',
};

export const PAUSED_WORDS = 'Paused while the app was in the background — resumed';
export const STALLED_WORDS = 'The sim stalled — picked up from the last saved week';
export const PICKED_UP_WORDS = 'Picked up the league sim where it stopped';

/** Who the run works for: the hub of the franchise being simmed. */
export interface SimHost {
  /** The league's key (worldKey): one run per league. */
  world: string;
  /** The franchise as it is now (with the year in progress after every saved week). */
  state(): FranchiseState;
  /** Save this (after every week and every season). */
  save(next: FranchiseState): Promise<void>;
  /** Open the League section (the chip's tap). */
  open?(): void;
}

export interface JobView {
  running: boolean;
  world: string | null;
  /** The run's progress as a whole (season x of the run's n), null before the first step. */
  progress: SimProgress | null;
  /** Seasons asked for, and finished so far. */
  seasons: number;
  played: number;
  /** One line about the last thing that happened ("Done: 5 seasons played.", the pause note), '' for none. */
  note: string;
}

export type JobEvent =
  | { type: 'start' }
  | { type: 'progress' }
  | { type: 'season'; state: FranchiseState }
  | { type: 'resumed'; why: 'background' | 'stall' | 'reopened'; words: string }
  | { type: 'done'; seasons: number; stopped: boolean; error?: string; paused?: StopWhy };

/** An unfinished run, as written down (with its stop: a season-loop run picked up stops where it would have). */
export interface PendingRun { world: string; until: number; stop?: SeasonStop }

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

export interface JobEnv {
  now(): number;
  /** simSeasons (tests: with a stand-in pool). */
  sim(state: FranchiseState, seasons: number, onProgress: (p: SimProgress) => void, onSeason: (next: FranchiseState) => Promise<void>, o: SimOptions): SimRun;
  /** Options for a leg (the plays store's sink, a test's config): asked again for every leg. */
  options(world: string): Promise<SimOptions>;
  storage: Store;
}

/** Seasons of history the league has. */
export const historyOf = (s: FranchiseState): number => leagueOf(s)?.history.length ?? 0;

// --- pure: what to do, from the clock ---------------------------------------------------------------------------------

export interface WatchState {
  running: boolean;
  visible: boolean;
  /** When the page hid (null: showing). */
  hiddenAt: number | null;
  /** When the first progress report came in after it hid (null: none yet). */
  hiddenStepAt: number | null;
  /** Back from a pause, waiting since (null: not waiting). */
  checkFrom: number | null;
  lastProgressAt: number;
}

/** The page shows again: was the run paused while it was hidden (no progress, or only the burst as it woke)? */
export const pausedWhileHidden = (w: WatchState, now: number, cfg = SIM_JOB): boolean =>
  w.running && w.hiddenAt !== null && now - w.hiddenAt >= cfg.minHiddenMs && (w.hiddenStepAt === null || now - w.hiddenStepAt <= cfg.burstMs);

/**
 * Every tick: 'restart' (start a new leg from the last saved week), 'resumed' (back from a pause and it carried on by
 * itself), or 'wait'.
 */
export function watchStep(w: WatchState, now: number, cfg = SIM_JOB): { act: 'wait' | 'resumed' | 'restart'; why?: 'background' | 'stall' } {
  if (!w.running || !w.visible) return { act: 'wait' };
  if (w.checkFrom !== null) {
    if (w.lastProgressAt >= w.checkFrom) return { act: 'resumed', why: 'background' };
    return now - w.checkFrom >= cfg.resumeCheckMs ? { act: 'restart', why: 'background' } : { act: 'wait' };
  }
  return now - w.lastProgressAt >= cfg.stallMs ? { act: 'restart', why: 'stall' } : { act: 'wait' };
}

/** A leg's progress as the whole run's: `before` seasons of the run were done when the leg began. */
export function runProgress(p: SimProgress, before: number, seasons: number): SimProgress {
  const legSeasons = p.seasons, share = (before + p.share * legSeasons) / Math.max(1, seasons);
  return { ...p, season: before + p.season, seasons, share };
}

/** The chip's words: "Simming 2031 · wk 7", "Simming 2031 · playoffs". */
export function chipWords(p: SimProgress | null): string {
  if (!p) return 'Simming the league';
  if (p.learning) return `Learning the rules · ${p.learning.done} of ${p.learning.games}`;
  const at = p.stage === 'season' ? `wk ${p.week}` : p.stage === 'playoffs' ? 'playoffs' : 'offseason';
  return `Simming ${p.year} · ${at}`;
}

/** What a paused season-loop run says (src/client/franchise/season.ts). */
export const PAUSE_WORDS: Record<StopWhy, string> = {
  week: 'Week done.',
  game: 'Your game is next.',
  draft: 'Season over. The draft is next.',
  summer: 'Season over. Your summer is next.',
};

/** What a finished run says. */
export function doneWords(r: { seasons: number; stopped: boolean; error?: string; paused?: StopWhy }): string {
  const n = `${r.seasons} season${r.seasons === 1 ? '' : 's'}`;
  if (r.error) return `The sim stopped: ${r.error}`;
  if (r.paused) return PAUSE_WORDS[r.paused];
  if (r.stopped) return `Stopped. ${r.seasons ? `${n} kept. ` : ''}Finished weeks are kept: Sim picks up where it stopped.`;
  return `Done: ${n} played.`;
}

export function readPending(s: Store, key = SIM_JOB.pendingKey): PendingRun | null {
  try {
    const v = JSON.parse(s?.getItem(key) ?? 'null') as Partial<PendingRun> | null;
    if (!v || typeof v.world !== 'string' || !Number.isInteger(v.until) || !(v.until! > 0)) return null;
    const stop = v.stop && typeof v.stop === 'object' && Number.isInteger(v.stop.year) && typeof v.stop.team === 'string' ? v.stop : undefined;
    return { world: v.world, until: v.until!, ...(stop ? { stop } : {}) };
  } catch { return null; }
}
const writePending = (s: Store, p: PendingRun | null, key = SIM_JOB.pendingKey): void => {
  try { if (p) s?.setItem(key, JSON.stringify(p)); else s?.removeItem(key); } catch { /* not kept: the run just isn't picked up after a reload */ }
};

// --- the job ----------------------------------------------------------------------------------------------------------

export interface SimJob {
  view(): JobView;
  /**
   * Sim `seasons` more for `host` (no-op while a run is on). `stop`: a season-loop run (src/league/myseason/stop.ts)
   * that ends paused where it says (a week, the person's next game, the draft room).
   */
  start(host: SimHost, seasons: number, stop?: SeasonStop): boolean;
  /** The user's Stop: the week in progress is dropped, finished weeks are kept. */
  stop(): void;
  /** Seasons a run of this league still has to play since it stopped for a summer (this one counts); 0: none did. It outlives a reload. */
  left(world: string, state: FranchiseState): number;
  /** A run for this league is on. */
  busy(world?: string): boolean;
  /** A new hub for the same league (the file opened again): the run saves through it from now on. */
  adopt(host: SimHost): void;
  /** The franchise opened: pick up a run its page lost (closed, reloaded, killed). True when one started. */
  resumePending(host: SimHost): boolean;
  /** Start a new leg from the last saved week (back from the background, a stall). */
  restart(why: 'background' | 'stall'): void;
  /** The page hid / showed (visibilitychange, pagehide, freeze). */
  hidden(): void;
  shown(): void;
  /** The clock: job_app.ts calls it every `tickMs`. */
  tick(): void;
  open(): void;
  on(f: (e: JobEvent) => void): () => void;
  /** Settles when the current run ends (tests). */
  settled(): Promise<void>;
}

export function newSimJob(env: JobEnv, cfg = SIM_JOB): SimJob {
  let host: SimHost | null = null, leg: SimRun | null = null, running = false;
  let until = 0, seasons = 0, played = 0, progress: SimProgress | null = null, note = '';
  let restarting: 'background' | 'stall' | null = null, userStop = false, ended: Promise<void> = Promise.resolve();
  let stop: SeasonStop | undefined;
  const w: WatchState = { running: false, visible: true, hiddenAt: null, hiddenStepAt: null, checkFrom: null, lastProgressAt: env.now() };
  const listeners = new Set<(e: JobEvent) => void>();
  const emit = (e: JobEvent): void => { for (const f of [...listeners]) { try { f(e); } catch (x) { console.warn('League sim listener failed.', x); } } };

  const say = (why: 'background' | 'stall' | 'reopened'): void => {
    const words = why === 'background' ? PAUSED_WORDS : why === 'stall' ? STALLED_WORDS : PICKED_UP_WORDS;
    note = words;
    emit({ type: 'resumed', why, words });
  };

  const loop = async (): Promise<void> => {
    let result: Omit<SimResult, 'seasons'> & { seasons: number } = { seasons: 0, stopped: false };
    try {
      for (;;) {
        const h = host!, s = h.state(), left = until - historyOf(s);
        if (left <= 0) break;
        const before = seasons - left, opts = await env.options(h.world);
        if (userStop) { result = { seasons: played, stopped: true }; break; }
        w.lastProgressAt = env.now();
        leg = env.sim(s, left, (p) => {
          progress = runProgress(p, before, seasons);
          w.lastProgressAt = env.now();
          if (w.hiddenAt !== null) w.hiddenStepAt ??= w.lastProgressAt;
          emit({ type: 'progress' });
        }, async (next) => {
          await host!.save(next);
          played++;
          emit({ type: 'season', state: next });
        }, { ...opts, onWeek: (next) => host!.save(next), onLearned: (next) => host!.save(next), ...(stop ? { stop } : {}) });
        const r = await leg.done;
        leg = null;
        if (restarting) { const why = restarting; restarting = null; w.checkFrom = null; say(why); continue; }
        if (r.paused && !userStop) { if (r.paused === 'summer') writePending(env.storage, { world: h.world, until }, cfg.owedKey + h.world); result = { seasons: played, stopped: false, paused: r.paused }; break; }
        if (r.error || r.stopped) { result = { seasons: played, stopped: true, ...(r.error ? { error: r.error } : {}) }; break; }
      }
      if (!userStop && !result.stopped && !result.paused) result = { seasons: played, stopped: false };
      if (userStop && !result.error) result = { seasons: played, stopped: true };
    } catch (e) {
      result = { seasons: played, stopped: true, error: (e as Error).message };
    }
    running = false; w.running = false;
    writePending(env.storage, null);
    note = doneWords(result);
    emit({ type: 'done', ...result });
  };

  const begin = (h: SimHost, target: number, why: 'reopened' | null, s?: SeasonStop): boolean => {
    if (running) return false;
    const len = historyOf(h.state());
    if (target <= len) return false;
    host = h; until = target; seasons = target - len; played = 0; progress = null; note = ''; stop = s;
    restarting = null; userStop = false; running = true;
    Object.assign(w, { running: true, hiddenAt: null, hiddenStepAt: null, checkFrom: null, lastProgressAt: env.now() });
    writePending(env.storage, null, cfg.owedKey + h.world);
    writePending(env.storage, { world: h.world, until, ...(s ? { stop: s } : {}) });
    emit({ type: 'start' });
    if (why) say(why);
    ended = loop();
    return true;
  };

  const restart = (why: 'background' | 'stall'): void => {
    if (!running || !leg || restarting || userStop) return;
    restarting = why;
    leg.stop();
  };

  return {
    view: () => ({ running, world: host?.world ?? null, progress, seasons, played, note }),
    start: (h, n, s) => begin(h, historyOf(h.state()) + Math.max(1, Math.floor(n)), null, s),
    stop() { if (!running) return; userStop = true; leg?.stop(); },
    left: (world, state) => (running ? 0 : pendingLeft(readPending(env.storage, cfg.owedKey + world), world, state)),
    busy: (world) => running && (world === undefined || host?.world === world),
    adopt(h) { if (host && h.world === host.world) host = h; },
    resumePending(h) {
      if (running) return false;
      const p = readPending(env.storage);
      if (!p || p.world !== h.world) return false;
      if (historyOf(h.state()) >= p.until) { writePending(env.storage, null); return false; }
      return begin(h, p.until, 'reopened', p.stop);
    },
    restart,
    hidden() { w.visible = false; if (w.hiddenAt === null) { w.hiddenAt = env.now(); w.hiddenStepAt = null; } },
    shown() {
      const now = env.now();
      if (pausedWhileHidden(w, now, cfg)) w.checkFrom = now;
      w.visible = true; w.hiddenAt = null; w.hiddenStepAt = null;
    },
    tick() {
      const s = watchStep(w, env.now(), cfg);
      if (s.act === 'resumed') { w.checkFrom = null; say('background'); }
      else if (s.act === 'restart') restart(s.why!);
    },
    open: () => host?.open?.(),
    on(f) { listeners.add(f); return () => { listeners.delete(f); }; },
    settled: () => ended,
  };
}

/** Seasons a pending run still has to play, for a pending run (pure: tested). */
export const pendingLeft = (p: PendingRun | null, world: string, state: FranchiseState): number =>
  p && p.world === world ? Math.max(0, p.until - historyOf(state)) : 0;

/** A run of `seasons` this long offers to keep the screen on. */
export const offersWake = (seasons: number, cfg = SIM_JOB): boolean => seasons >= cfg.wakeOfferSeasons;

export type { SimProgress };
