/** The one-page build's learned_worker_url.ts (demo/vite.config.ts swaps it in): the same worker carried inside the page, as sim_worker_url.inline.ts is. */
import type { LearnedWorker } from './learned_worker_url';
import PracticeWorker from './learned.worker?worker&inline';

export const makeLearnedWorker: (() => LearnedWorker) | null = typeof Worker === 'undefined' ? null : () => new PracticeWorker() as unknown as LearnedWorker;
