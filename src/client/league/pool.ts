/**
 * A pool of league sim workers (sim.worker.ts, made by sim_worker_url.ts): a week's games are dealt to whichever worker is free, results come
 * back in job order. A worker is a module file from the app's own origin (no blob or data URL: the CSP is 'self').
 * Any failure (no Worker, a worker that won't load or throws) rejects what's in flight and marks the pool broken; the
 * caller then carries on on the main thread (sim.ts).
 */
import { makeSimWorker } from './sim_worker_url';
import type { GameContext, GameJob, GameResult, LeagueWorld, SeasonDigest, SimReply, SimRequest, YearJob } from '../../league';

export const POOL = {
  /** Workers: one per core but one (the page keeps a core), at least `min`, at most `max`. */
  min: 1,
  max: 4,
  /** Cores assumed when the browser doesn't say. */
  fallbackCores: 2,
};

export const poolSize = (cores: number | undefined, cfg = POOL): number => Math.max(cfg.min, Math.min(cfg.max, (cores || cfg.fallbackCores) - 1));

export interface SimPool {
  readonly size: number;
  /** The year's shared data, to every worker (once a year). */
  setContext(key: number, context: GameContext): void;
  /** Play these jobs (for context `key`) in parallel; `onEach` after each one finishes. Results in job order. */
  play(key: number, jobs: readonly GameJob[], onEach?: (done: number) => void): Promise<GameResult[]>;
  /** The offseason after the year's last game, in a worker. */
  offseason(j: YearJob): Promise<LeagueWorld>;
  /** A finished season's digest for the plays store (merge, pack, index, rollup, player lines), in a worker. */
  digest(m: Omit<Extract<SimRequest, { type: 'digest' }>, 'type' | 'id'>): Promise<SeasonDigest>;
  /** Stop every worker now (in-flight work is dropped). */
  close(): void;
}

/** What a pool needs from a worker (a real `Worker`, or a stand-in). */
export interface WorkerLike {
  postMessage(m: SimRequest): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<SimReply>) => void) | null;
  onerror: ((e: ErrorEvent | Event) => void) | null;
  onmessageerror?: ((e: MessageEvent) => void) | null;
}


/** A pool of `size` workers, or null where workers can't be made. */
export function openPool(size: number, make: (() => WorkerLike) | null = makeSimWorker): SimPool | null {
  if (!make) return null;
  let workers: WorkerLike[];
  try { workers = Array.from({ length: size }, make); } catch { return null; }
  let nextId = 0, broken: Error | null = null;
  const waiting = new Map<number, { ok: (r: SimReply) => void; fail: (e: Error) => void }>();
  const busy = new Set<number>();
  const queue: SimRequest[] = [];
  const fail = (e: Error): void => {
    broken ??= e;
    for (const w of waiting.values()) w.fail(e);
    waiting.clear();
    queue.length = 0;
  };
  // Who is free takes the next job.
  const pump = (): void => {
    for (let i = 0; i < workers.length && queue.length; i++) {
      if (busy.has(i)) continue;
      busy.add(i);
      workers[i]!.postMessage(queue.shift()!);
    }
  };
  workers.forEach((w, i) => {
    w.onmessage = (e) => {
      busy.delete(i);
      const r = e.data, slot = waiting.get(r.id);
      waiting.delete(r.id);
      if (r.type === 'error') { fail(new Error(r.message)); return; }
      slot?.ok(r);
      pump();
    };
    w.onerror = (e) => { if ('preventDefault' in e) e.preventDefault(); fail(new Error((e as ErrorEvent).message || 'a sim worker failed')); };
    w.onmessageerror = () => fail(new Error('a sim worker sent something unreadable'));
  });
  const ask = (m: SimRequest & { id: number }): Promise<SimReply> => new Promise((ok, no) => {
    if (broken) { no(broken); return; }
    waiting.set(m.id, { ok, fail: no });
    queue.push(m);
    pump();
  });
  return {
    size,
    setContext(key, context) { if (!broken) for (const w of workers) w.postMessage({ type: 'context', key, context }); },
    async play(key, jobs, onEach) {
      let done = 0;
      return Promise.all(jobs.map(async (job) => {
        const r = await ask({ type: 'game', id: nextId++, key, job });
        if (r.type !== 'game') throw new Error('a sim worker answered out of turn');
        onEach?.(++done);
        return r.result;
      }));
    },
    async offseason(j) {
      const r = await ask({ type: 'offseason', id: nextId++, start: j.start, season: j.season, ruled: j.ruled, cfg: j.cfg });
      if (r.type !== 'offseason') throw new Error('a sim worker answered out of turn');
      return r.world;
    },
    async digest(m) {
      const r = await ask({ ...m, type: 'digest', id: nextId++ });
      if (r.type !== 'digest') throw new Error('a sim worker answered out of turn');
      return r.digest;
    },
    close() { fail(new Error('stopped')); for (const w of workers) w.terminate(); },
  };
}
