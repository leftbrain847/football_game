/**
 * A league sim worker: plays the games and the offseason it is sent (src/league/remote.ts does the work; this file
 * only wires it to messages). Built by Vite as its own module file, loaded from the app's own origin (CSP 'self').
 */
import { handleSim, newSimWorker, type SimRequest } from '../../league/remote';

let state = newSimWorker();
/** The worker's global, as much of it as this uses (the DOM lib types `self` as a window). */
const scope = self as unknown as { onmessage: ((e: MessageEvent<SimRequest>) => void) | null; postMessage(m: unknown): void };
scope.onmessage = (e: MessageEvent<SimRequest>) => {
  const r = handleSim(state, e.data);
  state = r.state;
  if (r.reply) scope.postMessage(r.reply);
};
