/**
 * How Explore makes its scan worker: a module file Vite builds next to the app (scan.worker.ts), loaded from the
 * app's own origin (CSP 'self'). The sprint demo is one page with no files beside it, so its build swaps this module
 * for scan_worker_url.none.ts (no worker: scans run on the main thread, a few seasons at a time).
 */
export interface ScanWorkerLike { postMessage(m: unknown): void; onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: unknown) => void) | null; terminate(): void }

export const makeScanWorker: (() => ScanWorkerLike) | null =
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' }) as unknown as ScanWorkerLike;
