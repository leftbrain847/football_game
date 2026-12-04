/**
 * NFL Data's worker: builds the package's model from one season of the league's play log (src/league/nfldata/remote.ts
 * does the work; this file only wires it to messages). Built by Vite as its own module file, loaded from the app's own
 * origin (CSP 'self').
 */
import { runNflDataJob, type NflDataJob } from '../../league/nfldata/remote';

const scope = self as unknown as { onmessage: ((e: MessageEvent<NflDataJob>) => void) | null; postMessage(m: unknown): void };
scope.onmessage = (e: MessageEvent<NflDataJob>) => scope.postMessage(runNflDataJob(e.data));
