/**
 * A pool of league sim workers (sim.worker.ts, made by sim_worker_url.ts): a week's games are dealt to whichever worker is free, results come
 * back in job order. A worker is a module file from the app's own origin (no blob or data URL: the CSP is 'self'); in the
 * one-page build, which has no files beside it, it starts from a blob of the code the page carries.
 * Any failure (no Worker, a worker that won't load or throws) rejects what's in flight and marks the pool broken; the
 * caller then carries on on the main thread (sim.ts).
 */
import { makeSimWorker } from './sim_worker_url';
import type { EpModel } from '../../league/adapt/epa';
import type { BootJob } from '../../league/ep_bootstrap';
import type { PracticeJob, PracticeSnap } from '../../league/trait_practice';
import { newLearning } from '../../league/learning/config';
import { practiceShares, shareSummer, type GameContext, type GameJob, type GameResult, type LeagueWorld, type SeasonDigest, type SimReply, type SimRequest, type YearJob } from '../../league';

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
  /** Play a bootstrap sim's practice games (for context `key`) in parallel, as `play`. Their samples, in job order. */
  bootstrap(key: number, jobs: readonly BootJob[], onEach?: (done: number) => void): Promise<EpModel[]>;
  /** One game of the teams' practice (for context `key`), in a worker. */
  teamPractice(key: number, job: PracticeJob): Promise<PracticeSnap[]>;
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


/**
 * The fields of `next` that aren't the very same objects as in `prev` (null when it shares too little, or has other
 * keys: send it whole). `{ ...prev, ...patch }` then has every field of `next`, the same values.
 */
export function contextPatch(prev: GameContext, next: GameContext): Partial<GameContext> | null {
  const a = Object.keys(prev), b = Object.keys(next);
  if (a.length !== b.length || b.some((k) => !(k in prev))) return null;
  const patch: Record<string, unknown> = {};
  for (const k of b) if ((prev as unknown as Record<string, unknown>)[k] !== (next as unknown as Record<string, unknown>)[k]) patch[k] = (next as unknown as Record<string, unknown>)[k];
  // The franchise is what's worth not sending: a context with a new one goes whole.
  return 'franchise' in patch ? null : (patch as Partial<GameContext>);
}

/** A pool of `size` workers, or null where workers can't be made. */
export function openPool(size: number, make: (() => WorkerLike) | null = makeSimWorker): SimPool | null {
  if (!make) return null;
  let workers: WorkerLike[];
  try { workers = Array.from({ length: size }, make); } catch { return null; }
  let nextId = 0, summers = 0, broken: Error | null = null;
  /** The context every worker has now (they all get each one, in order). */
  let last: { key: number; context: GameContext } | null = null;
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
      // The job that threw is out of `waiting` already: tell it too, or its caller waits forever.
      if (r.type === 'error') { const e = new Error(r.message); slot?.fail(e); fail(e); return; }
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
    setContext(key, context) {
      if (broken) return;
      // Each week only the film and the decision records change (`withFilm`): send those, not the whole franchise again.
      const patch = last ? contextPatch(last.context, context) : null;
      for (const w of workers) w.postMessage(patch && last ? { type: 'contextPatch', key, from: last.key, patch } : { type: 'context', key, context });
      last = { key, context };
    },
    async play(key, jobs, onEach) {
      let done = 0;
      return Promise.all(jobs.map(async (job) => {
        const r = await ask({ type: 'game', id: nextId++, key, job });
        if (r.type !== 'game') throw new Error('a sim worker answered out of turn');
        onEach?.(++done);
        return r.result;
      }));
    },
    async bootstrap(key, jobs, onEach) {
      let done = 0;
      return Promise.all(jobs.map(async (job) => {
        const r = await ask({ type: 'bootstrap', id: nextId++, key, job });
        if (r.type !== 'bootstrap') throw new Error('a sim worker answered out of turn');
        onEach?.(++done);
        return r.ep;
      }));
    },
    async teamPractice(key, job) {
      const r = await ask({ type: 'teamPractice', id: nextId++, key, job });
      if (r.type !== 'teamPractice') throw new Error('a sim worker answered out of turn');
      return r.snaps;
    },
    async offseason(j) {
      const about = { start: j.start, season: j.season, ruled: j.ruled, cfg: j.cfg, ...(j.draft ? { draft: j.draft } : {}), ...(j.summer ? { summer: j.summer } : {}), ...(j.team ? { team: j.team } : {}) };
      let done: { practice: [string, number][]; shared?: number } | null = null;
      if (size > 1 && newLearning(j.start.franchise)) {
        // On the new learning the staffs practice their ideas and the league tries its plays, several times classic's
        // work: every worker lays the summer out once and takes small pieces of it as it comes free, then one of them runs
        // the offseason looking the scores up (same world).
        const key = ++summers;
        if (!broken) for (const w of workers) w.postMessage({ type: 'summer', key, ...about });
        const practice = await shareSummer(j, size, async (task) => {
          const p = await ask({ type: 'summerTask', id: nextId++, key, task });
          if (p.type !== 'summerTask') throw new Error('a sim worker answered out of turn');
          return p.piece;
        });
        done = { practice, shared: key };
      } else {
        // An adaptive league's staffs practice their new ideas (most of the offseason's work): every worker works out a
        // share of the teams' practice ahead, then one worker runs the offseason looking the scores up (same world).
        const shares = size > 1 ? practiceShares(j, size) : [];
        if (shares.length > 1) {
          const { team: _team, ...what } = about, replies = await Promise.all(shares.map((teams) => ask({ type: 'practice', id: nextId++, ...what, teams })));
          done = { practice: replies.flatMap((x) => { if (x.type !== 'practice') throw new Error('a sim worker answered out of turn'); return x.entries; }) };
        }
      }
      const r = await ask({ type: 'offseason', id: nextId++, ...about, ...done });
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
