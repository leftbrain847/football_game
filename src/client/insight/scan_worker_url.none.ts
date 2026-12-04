/** The sprint demo's stand-in for scan_worker_url.ts: no worker file to load, so Explore scans on the main thread. */
import type { ScanWorkerLike } from './scan_worker_url';

export type { ScanWorkerLike } from './scan_worker_url';
export const makeScanWorker: (() => ScanWorkerLike) | null = null;
