/** The learned drill's coach worker, or null where there are none (the page coaches between snaps itself). */
import type { ToCoach, FromCoach } from './learned.worker';

export interface LearnedWorker { postMessage(m: ToCoach): void; onmessage: ((e: { data: FromCoach }) => void) | null; onerror: ((e: unknown) => void) | null; terminate(): void }
export const makeLearnedWorker: (() => LearnedWorker) | null =
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./learned.worker.ts', import.meta.url), { type: 'module' }) as unknown as LearnedWorker;
