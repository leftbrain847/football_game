// Load-time marks: where a page's time goes before the first full frame (assets, morphs, the face bake's steps, the
// groom, shader compile). Off by default (a game pays nothing); the close-up lab turns it on (LAB.load.marks) and shows
// the sums in __lab.phone() and the ?perf=1 line. Each span is also a performance.measure named `<prefix><name>`, so a
// browser's performance panel shows them.

/** Settings: on (record spans), prefix (of each performance.measure's name). */
export const LOAD_MARKS = { on: false, prefix: 'load:' };

const sums = new Map();

/** Add ms to a named span: from t0 to t1 (default now), also as a performance.measure. */
export function addSpan(name, t0, t1 = performance.now(), M = LOAD_MARKS) {
  if (!M.on) return;
  sums.set(name, (sums.get(name) || 0) + (t1 - t0));
  try { performance.measure(M.prefix + name, { start: t0, end: t1 }); } catch { /* no User Timing L3 */ }
}

/** Run f (sync or async), recording its time as `name` when marks are on. */
export function timed(name, f, M = LOAD_MARKS) {
  if (!M.on) return f();
  const t0 = performance.now(), r = f();
  if (r && typeof r.then === 'function') return r.then((v) => { addSpan(name, t0, undefined, M); return v; });
  addSpan(name, t0, undefined, M); return r;
}

/** The recorded spans so far, ms by name (rounded). */
export function loadBreakdown() { return Object.fromEntries([...sums].map(([k, v]) => [k, Math.round(v)])); }

/** A breakdown closed at `readyMs` (from navigation start): adds ready, and wait = the time no top-level span covers
 * (frames waited for, timers, garbage collection). Steps (names with a dot) sit inside their parent and aren't summed. */
export function closeBreakdown(b, readyMs) {
  const covered = Object.entries(b).filter(([k]) => !k.includes('.')).reduce((s, [, v]) => s + v, 0);
  return { ...b, wait: Math.max(0, Math.round(readyMs - covered)), ready: Math.round(readyMs) };
}

/** Forget the recorded spans. */
export function clearLoadMarks() { sums.clear(); }

/** The biggest top-level spans (names without a dot) as one short line: `bake 2150 · groom 900 · …`. */
export function breakdownLine(b = loadBreakdown(), n = 6) {
  return Object.entries(b).filter(([k]) => !k.includes('.') && k !== 'ready').sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join(' · ');
}
