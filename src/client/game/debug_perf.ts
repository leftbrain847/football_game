// The frame overlay, behind #debug (or ?debug=1) only (J, 2026-12-18: "Keep the overlay behind #debug only"): the
// league and game seeds and both teams, how long the page took to settle, the worst frame in the last second, the play
// number, and which tasks ran in the last slow frame. Off, every call here returns at once (or just runs its task).

/** What the overlay counts as slow and settled (ms). */
export const DEBUG_PERF = {
  /** A frame gap above this is slow. */
  slowMs: 50,
  /** "Worst" looks back this far. */
  windowMs: 1000,
  /** No slow frame for this long counts as settled. */
  settledMs: 3000,
  /** The text is redrawn at most this often. */
  refreshMs: 250,
  /** Slow frames this soon after the overlay starts are the page's own start-up, not counted. */
  graceMs: 300,
};

/** On with #debug in the address (a claude.ai artifact passes only a plain #name) or ?debug=1. */
export function debugPerfOn(loc: { search: string; hash: string } | undefined = typeof location !== 'undefined' ? location : undefined): boolean {
  return !!loc && (new URLSearchParams(loc.search).get('debug') === '1' || loc.hash === '#debug');
}

const ON = debugPerfOn();

let ran: { name: string; ms: number }[] = [];
let play = 0;
let wasLive = false;
let info: () => string = () => '';

/** The lines that name what is being played (seeds, teams), read on every refresh. */
export function perfInfo(f: () => string): void {
  if (ON) info = f;
}

/** Runs `f`; with the overlay on, notes that task `name` ran in this frame and how long it took. */
export function perfRun<T>(name: string, f: () => T): T {
  if (!ON) return f();
  const t0 = performance.now();
  try {
    return f();
  } finally {
    ran.push({ name, ms: performance.now() - t0 });
  }
}

/** Every frame, whether the snap is live: counts the plays (each move into live). */
export function perfPlay(live: boolean): void {
  if (!ON) return;
  if (live && !wasLive) play++;
  wasLive = live;
}

/** Puts the overlay under `parent` (only when on). */
export function startPerfOverlay(parent: HTMLElement): void {
  if (!ON) return;
  const D = DEBUG_PERF;
  const box = document.createElement('div');
  box.className = 'debug-perf';
  parent.appendChild(box);
  const gaps: { at: number; gap: number }[] = [];
  const t0 = performance.now();
  let prev = t0, shown = 0, lastSlowAt = 0;
  let lastSlow: { gap: number; at: number; tasks: { name: string; ms: number }[] } | null = null;
  const tick = (now: number): void => {
    if (!box.isConnected) return;
    const gap = now - prev;
    prev = now;
    gaps.push({ at: now, gap });
    while ((gaps[0]?.at ?? now) < now - D.windowMs) gaps.shift();
    if (gap > D.slowMs && now - t0 > D.graceMs) {
      lastSlow = { gap, at: now, tasks: ran };
      lastSlowAt = now;
    }
    ran = [];
    if (now - shown > D.refreshMs) {
      shown = now;
      const worst = gaps.reduce((m, g) => Math.max(m, g.gap), 0);
      const slow = lastSlow ? `${Math.round(lastSlow.gap)} ms, ${((now - lastSlow.at) / 1000).toFixed(0)} s ago: ${lastSlow.tasks.length ? summarize(lastSlow.tasks) : 'no tracked task'}` : 'none yet';
      const settle = lastSlowAt ? `${((lastSlowAt - t0) / 1000).toFixed(1)} s${now - lastSlowAt > D.settledMs ? ' (settled)' : ' (still slow)'}` : 'no slow frame yet';
      box.textContent = `${info()}\nsettle: ${settle}\nworst 1s: ${Math.round(worst)} ms\nplay: ${play}\nlast slow: ${slow}`;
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
