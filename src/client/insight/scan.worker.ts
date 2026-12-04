/**
 * The Explore scan worker: answers questions over season indexes off the main thread (scan_handler.ts does the work;
 * this file only wires it to messages). Built by Vite as its own module file, loaded from the app's own origin (CSP
 * 'self': no blob or data workers).
 */
import { handleScan, newScanState, type ScanRequest } from './scan_handler';

const state = newScanState();
const scope = self as unknown as { onmessage: ((e: MessageEvent<ScanRequest>) => void) | null; postMessage(m: unknown): void };
scope.onmessage = (e: MessageEvent<ScanRequest>) => {
  const r = handleScan(state, e.data, () => performance.now());
  if (r) scope.postMessage(r);
};
