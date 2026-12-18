// UAT-only frame overlay behind ?debug=1 (J, 2026-12-18 14:20): worst frame in the last second, the play number, and
// which warm-up task ran in the last slow frame. Without ?debug=1 every call here is a no-op.

// ?debug=1, or #debug where a query string can't reach the page (a claude.ai artifact passes only a plain #name).
const ON = typeof location !== 'undefined' && (new URLSearchParams(location.search).get('debug') === '1' || location.hash === '#debug');

/** Frame gap (ms) above which a frame counts as slow. */
const SLOW_MS = 50;
/** How far back "worst frame" looks (ms). */
const WINDOW_MS = 1000;

let ran: { name: string; ms: number }[] = [];
let lastSlow: { gap: number; at: number; tasks: { name: string; ms: number }[] } | null = null;
let play = 0;
let wasLive = false;
let info: () => string = () => '';

/** Sets the lines that name what is being played (league seed, game seed, teams), read on every refresh. */
export function perfInfo(f: () => string): void {
  if (ON) info = f;
}

/** Runs `f`, and when the overlay is on, records that task `name` ran (and how long) since the last frame. */
export function perfRun<T>(name: string, f: () => T): T {
  if (!ON) return f();
  const t0 = performance.now();
  try {
    return f();
  } finally {
    ran.push({ name, ms: performance.now() - t0 });
  }
}

/** Records a task that timed itself. */
export function perfRecord(name: string, ms: number): void {
  if (ON) ran.push({ name, ms });
}

/** Called every frame with whether the snap is live: counts plays on each move into live. */
export function perfPlay(live: boolean): void {
  if (!ON) return;
  if (live && !wasLive) play++;
  wasLive = live;
}

/** Starts the overlay under `parent` (only with ?debug=1). */
export function startPerfOverlay(parent: HTMLElement): void {
  if (!ON) return;
  const box = document.createElement('div');
  box.className = 'debug-perf';
  parent.appendChild(box);
  const gaps: { at: number; gap: number }[] = [];
  let prev = performance.now();
  let shown = 0;
  const tick = (now: number): void => {
    if (!box.isConnected) return;
    const gap = now - prev;
    prev = now;
    gaps.push({ at: now, gap });
    while ((gaps[0]?.at ?? now) < now - WINDOW_MS) gaps.shift();
    if (gap > SLOW_MS) lastSlow = { gap, at: now, tasks: ran };
    ran = [];
    if (now - shown > 250) {
      shown = now;
      const worst = gaps.reduce((m, g) => Math.max(m, g.gap), 0);
      const slow = lastSlow
        ? `${Math.round(lastSlow.gap)} ms, ${((now - lastSlow.at) / 1000).toFixed(0)} s ago: ` +
          (lastSlow.tasks.length
            ? summarize(lastSlow.tasks)
            : 'no warm-up task')
        : 'none yet';
      box.textContent = `${info()}\nworst 1s: ${Math.round(worst)} ms\nplay: ${play}\nlast slow: ${slow}`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function summarize(tasks: { name: string; ms: number }[]): string {
  const by = new Map<string, number>();
  for (const t of tasks) by.set(t.name, (by.get(t.name) ?? 0) + t.ms);
  return [...by].map(([n, ms]) => (ms > 0 ? `${n} ${Math.round(ms)} ms` : n)).join(', ');
}
