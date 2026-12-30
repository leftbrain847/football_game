/** The gauntlet-only page's stand-in for sim_worker_url.ts (gauntlet_only/vite.config.ts): it sims no league, so it carries no worker. */
import type { WorkerLike } from './pool';

export const makeSimWorker: (() => WorkerLike) | null = null;
