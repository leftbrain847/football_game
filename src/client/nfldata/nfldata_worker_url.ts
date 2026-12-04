/**
 * How NFL Data makes its worker: a module file Vite builds next to the app (nfldata.worker.ts), loaded from the app's
 * own origin (CSP 'self': no blob or data workers). The sprint demo is one page with no files beside it, so its build
 * swaps this module for nfldata_worker_url.none.ts and the model is built on the main thread.
 */
export interface NflDataWorker {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage(m: unknown): void;
  terminate(): void;
}

export const makeNflDataWorker: (() => NflDataWorker) | null =
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./nfldata.worker.ts', import.meta.url), { type: 'module' }) as unknown as NflDataWorker;
