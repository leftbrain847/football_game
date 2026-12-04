/** The sprint demo's stand-in for nfldata_worker_url.ts: no worker file to load, so NFL Data builds on the main thread. */
export interface NflDataWorker {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage(m: unknown): void;
  terminate(): void;
}

export const makeNflDataWorker: (() => NflDataWorker) | null = null;
