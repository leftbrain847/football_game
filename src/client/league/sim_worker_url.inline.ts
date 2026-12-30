/**
 * The one-page build's sim_worker_url.ts (demo/vite.config.ts swaps it in): the same worker, its code carried inside
 * the page and started from a blob, since that page has no files beside it. Nothing is loaded from anywhere. A host
 * that refuses blob workers makes the pool fail (`openPool`, or its first job), and the sim runs on the page's own
 * thread, as it does without any.
 */
import type { WorkerLike } from './pool';
import SimWorker from './sim.worker?worker&inline';

export const makeSimWorker: (() => WorkerLike) | null = typeof Worker === 'undefined' ? null : () => new SimWorker() as unknown as WorkerLike;
