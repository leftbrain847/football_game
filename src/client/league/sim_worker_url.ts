/**
 * How the League sim makes a worker: a module file Vite builds next to the app (src/client/league/sim.worker.ts),
 * loaded from the app's own origin (the CSP is 'self': no blob or data workers). The one-page build has no files beside
 * it, so it swaps this module for sim_worker_url.inline.ts, which carries the worker's code in the page.
 */
import type { WorkerLike } from './pool';

export const makeSimWorker: (() => WorkerLike) | null =
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
