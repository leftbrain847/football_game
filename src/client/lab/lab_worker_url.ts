/**
 * How the rules lab makes a worker: a module file Vite builds next to the app (lab.worker.ts), loaded from the app's
 * own origin (CSP 'self': no blob or data workers). The sprint demo is one page with no files beside it, so its build
 * swaps this module for lab_worker_url.none.ts (no worker: the lab runs on the page, a part at a time).
 */
export interface LabWorkerLike { postMessage(m: unknown): void; onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: unknown) => void) | null; terminate(): void }

export const makeLabWorker: (() => LabWorkerLike) | null =
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' }) as unknown as LabWorkerLike;
