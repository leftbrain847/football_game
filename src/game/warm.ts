/**
 * Warming the real players in slices (J, 2026-12-06: "When first loading a game, switching to run takes too long").
 *
 * Measured on first load: 3d_engine's skinned players arrive while the play picker is up, and swapping them in built
 * all 22 figures in one go. Each new body shape sews its gear (garment shells, `gearFor` in figures.js) on the main
 * thread, so the page froze until all 22 were done and a tap on Run waited behind it. The gear is cached per body and
 * uniform, so the screen now warms that cache one figure at a time when the page is idle (`runSlice`), keeps the stand-ins
 * playing meanwhile, and swaps the real players in once every figure on the field is warm (between plays, never mid-snap).
 *
 * Pure: the clock and the jobs are handed in.
 */

export interface WarmConfig {
  /** Work this long per slice, ms (at least one job runs, however long it takes: a body's gear can't be split). */
  sliceMs: number;
  /** Slices wait for the page to be idle (a frame and any tap go first), but no longer than this, ms. */
  idleWaitMs: number;
  /** Where the browser can't say when it's idle: this long between slices, ms. */
  gapMs: number;
  /** Start only once the field has drawn this many frames. */
  afterFrames: number;
  /** The stadium's shaders link before its first frame (`compileAsync`), drawn anyway after this long, ms. */
  venueWaitMs: number;
}

export const DEFAULT_WARM: WarmConfig = { sliceMs: 12, idleWaitMs: 400, gapMs: 16, afterFrames: 30, venueWaitMs: 4000 };

/**
 * Run jobs off the front of `jobs` (it is consumed) until `sliceMs` has passed since the slice began: always at least
 * one, never more than are left. Returns how many ran.
 */
export function runSlice(jobs: (() => void)[], now: () => number, cfg: WarmConfig = DEFAULT_WARM): number {
  const t0 = now();
  let n = 0;
  while (jobs.length) {
    jobs.shift()!();
    n++;
    if (now() - t0 >= cfg.sliceMs) break;
  }
  return n;
}

/**
 * Whether a finished warm-up swaps the players in now: only while the play is lined up (the picker, presnap). Live or
 * after the whistle (figures in a tackle, held in their last pose) it waits for the next snap's line-up.
 */
export function canSwapKit(phase: string): boolean {
  return phase === 'presnap';
}
