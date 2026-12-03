/**
 * How the League sim makes a worker: a module file Vite builds next to the app (src/client/league/sim.worker.ts),
 * loaded from the app's own origin (the CSP is 'self': no blob or data workers). The sprint demo is one
 * self-contained page with no files beside it, so its build swaps this module for sim_worker_url.none.ts (no workers;
 * the sim runs on the main thread).
 */
import type { WorkerLike } from './pool';

export const makeSimWorker: (() => WorkerLike) | null =
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
