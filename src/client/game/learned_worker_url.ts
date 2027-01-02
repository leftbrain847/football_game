/** The learned drill's practice worker, or null where there are none (the page practices between snaps itself). */
import type { ToPractice, FromPractice } from './learned.worker';

export interface LearnedWorker { postMessage(m: ToPractice): void; onmessage: ((e: { data: FromPractice }) => void) | null; onerror: ((e: unknown) => void) | null; terminate(): void }
export const makeLearnedWorker: (() => LearnedWorker) | null =
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./learned.worker.ts', import.meta.url), { type: 'module' }) as unknown as LearnedWorker;
