/** The sprint demo's stand-in for sim_worker_url.ts: no worker file to load, so the League sim runs on the main thread. */
import type { WorkerLike } from './pool';

export const makeSimWorker: (() => WorkerLike) | null = null;
