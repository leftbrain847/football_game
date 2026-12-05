/** The sprint demo's stand-in for lab_worker_url.ts: no worker file to load, so the lab runs on the page. */
import type { LabWorkerLike } from './lab_worker_url';

export type { LabWorkerLike } from './lab_worker_url';
export const makeLabWorker: (() => LabWorkerLike) | null = null;
