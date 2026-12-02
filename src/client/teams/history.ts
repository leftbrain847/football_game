/** Undo and redo over plain-JSON states, as strings so nothing shared can change behind the stack's back. */
export interface History { past: string[]; future: string[]; limit: number }

export const newHistory = (limit: number): History => ({ past: [], future: [], limit });

/** Remember `state` before a change. A new change clears redo. */
export function record(hist: History, state: unknown): void {
  const s = JSON.stringify(state);
  if (hist.past[hist.past.length - 1] === s) return;
  hist.past.push(s);
  if (hist.past.length > hist.limit) hist.past.shift();
  hist.future.length = 0;
}

/** The state before `current`, or null. */
export function undo<T>(hist: History, current: T): T | null {
  const prev = hist.past.pop();
  if (prev === undefined) return null;
  hist.future.push(JSON.stringify(current));
  return JSON.parse(prev) as T;
}

/** The state undo left, or null. */
export function redo<T>(hist: History, current: T): T | null {
  const next = hist.future.pop();
  if (next === undefined) return null;
  hist.past.push(JSON.stringify(current));
  return JSON.parse(next) as T;
}
