/**
 * The rules lab worker: plays one part of a lab (src/league/lab `runLabPart`) per message, off the main thread (run.ts
 * deals them). Built by Vite as its own module file, loaded from the app's own origin (CSP 'self').
 */
import { runLabPart } from '../../league/lab';
import type { LabReply, LabRequest } from './run';

const scope = self as unknown as { onmessage: ((e: MessageEvent<LabRequest>) => void) | null; postMessage(m: LabReply): void };
scope.onmessage = (e: MessageEvent<LabRequest>) => {
  const { id, rules, part, cfg } = e.data;
  try {
    scope.postMessage({ id, result: runLabPart(rules, part, cfg) });
  } catch (err) {
    scope.postMessage({ id, error: (err as Error).message });
  }
};
