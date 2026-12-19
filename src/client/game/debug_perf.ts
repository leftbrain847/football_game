// UAT-only frame overlay behind ?debug=1 (J, 2026-12-18 14:20): worst frame in the last second, the play number, and
// which warm-up task ran in the last slow frame. Without ?debug=1 every call here is a no-op.

// ?debug=1, or #debug where a query string can't reach the page (a claude.ai artifact passes only a plain #name).
const ON_ = typeof location !== 'undefined' && (new URLSearchParams(location.search).get('debug') === '1' || location.hash === '#debug');

const ON = ON_ || (typeof location !== 'undefined' && (location.hash === '#debug-lean' || location.hash === '#debug-next' || location.hash === '#debug-lean-lod'));
/** #debug-lean-lod: lean, and each body builds only the detail level it is drawn at; other levels when first needed. */
export const PERF_LAZY_LOD = typeof location !== 'undefined' && location.hash === '#debug-lean-lod';
if (PERF_LAZY_LOD) (globalThis as Record<string, unknown>).__lazyLod = true;
/** #debug-next: the roster warm-up covers only the next unit's starters (no deeper rows, no pool). */
export const PERF_NEXT = typeof location !== 'undefined' && location.hash === '#debug-next';
/** #debug-lean: no roster warm-up; a body is built when it first lines up (the investigation's lean mode). */
export const PERF_LEAN = typeof location !== 'undefined' && (location.hash === '#debug-lean' || location.hash === '#debug-lean-lod');
if (ON) {
  const G = globalThis as Record<string, unknown>;
  G.__gearPhases = [];
  G.__gearUsed = {};
  G.__gearCtx = 'other';
}
/** Tags gear built inside `f` with `ctx` (who asked for it). */
export function perfCtx<T>(ctx: string, f: () => T): T {
  if (!ON) return f();
  const G = globalThis as Record<string, unknown>, was = G.__gearCtx;
  G.__gearCtx = ctx;
  try {
    return f();
  } finally {
    G.__gearCtx = was;
  }
}
const phases: { at: number; live: boolean; play: number }[] = [];

/** Frame gap (ms) above which a frame counts as slow. */
const SLOW_MS = 50;
/** How far back "worst frame" looks (ms). */
const WINDOW_MS = 1000;
/** Quiet this long (no slow frame) counts as settled (ms). */
const SETTLED_MS = 3000;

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
    perfRecord(name, performance.now() - t0);
  }
}

/** Per task: how many times it ran, total and longest ms (for the investigation; read from `__perf`). */
const totals: Record<string, { n: number; ms: number; max: number }> = {};
/** One entry per warm job: which list, the body it sewed (roster jobs), and how long it took. */
const jobs: { kind: string; at: number; ms: number; team?: number; heightIn?: number; weightLb?: number; position?: string }[] = [];
let t0Open = 0;
let lastSlowAt = 0;

/** Runs one warm job and records its time and body. */
export function perfJob(kind: string, body: { team: number; body: { heightIn: number; weightLb: number; position?: string } } | null, f: () => void): void {
  if (!ON) return f();
  const t = performance.now();
  perfCtx(kind, f);
  jobs.push({ kind, at: t - t0Open, ms: performance.now() - t, ...(body ? { team: body.team, heightIn: body.body.heightIn, weightLb: body.body.weightLb, position: body.body.position } : {}) });
}

/** Records a task that timed itself. */
export function perfRecord(name: string, ms: number): void {
  if (!ON) return;
  ran.push({ name, ms });
  const t = (totals[name] ??= { n: 0, ms: 0, max: 0 });
  t.n++;
  t.ms += ms;
  t.max = Math.max(t.max, ms);
}

/** Called every frame with whether the snap is live: counts plays on each move into live. */
export function perfPlay(live: boolean): void {
  if (!ON) return;
  if (PERF_LAZY_LOD) (globalThis as Record<string, unknown>).__perfLive = live;
  if (live && !wasLive) play++;
  if (live !== wasLive) phases.push({ at: (performance.now() - t0Open) / 1000, live, play });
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
  t0Open = prev;
  const slowFrames: { at: number; gap: number; tasks: string }[] = [];
  const allGaps: number[] = [];
  (globalThis as Record<string, unknown>).__perf = { totals, jobs, slowFrames, phases, gaps: allGaps, settle: () => (lastSlowAt ? (lastSlowAt - t0Open) / 1000 : 0) };
  let shown = 0;
  const tick = (now: number): void => {
    if (!box.isConnected) return;
    const gap = now - prev;
    prev = now;
    gaps.push({ at: now, gap });
    allGaps.push(Math.round(gap));
    while ((gaps[0]?.at ?? now) < now - WINDOW_MS) gaps.shift();
    if (gap > SLOW_MS && now - t0Open > 300) {
      lastSlow = { gap, at: now, tasks: ran };
      lastSlowAt = now;
      slowFrames.push({ at: (now - t0Open) / 1000, gap, tasks: summarize(ran) });
    }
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
      const settled = lastSlowAt && now - lastSlowAt > SETTLED_MS;
      const settle = lastSlowAt ? `${((lastSlowAt - t0Open) / 1000).toFixed(1)} s${settled ? ' (settled)' : ' (still slow)'}` : 'no slow frame yet';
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
