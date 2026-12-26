/** Try it at a size, on the page (src/client/sandbox/tryrun.ts): the run is played in slices and can be dropped. */
import { describe, expect, it } from 'vitest';
import { TRY_RUN_VIEW, playTryRun } from '../../src/client/sandbox/tryrun';
import type { TryRun, TryRunResult } from '../../src/league/sandbox/tryrun';

/** A run whose every snap takes `ms` of work. */
function fakeRun(size: number, ms: number): TryRun & { calls: number[] } {
  let n = 0;
  const calls: number[] = [];
  return {
    size, calls,
    snaps: () => n,
    done: () => n >= size,
    advance: (most) => { calls.push(most); const until = performance.now() + ms; while (performance.now() < until); n = Math.min(size, n + most); },
    result: () => ({ snaps: n }) as TryRunResult,
  };
}

describe('playTryRun', () => {
  it('plays to the end a slice at a time, reporting progress, never one long block', async () => {
    const run = fakeRun(12, TRY_RUN_VIEW.sliceMs / 2), seen: number[] = [];
    const res = await playTryRun(run, (n) => seen.push(n), () => true);
    expect(res?.snaps).toBe(12);
    expect(seen.at(-1)).toBe(12);
    // Several slices (the page gets a turn between them), each a snap at a time.
    expect(seen.length).toBeGreaterThan(2);
    expect(run.calls.every((c) => c === 1)).toBe(true);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThan(seen[i - 1]!);
  });
  it('stops where it stands once nobody wants it', async () => {
    const run = fakeRun(50, 1);
    let want = true;
    const res = await playTryRun(run, (n) => { if (n >= 5) want = false; }, () => want);
    expect(res).toBeNull();
    expect(run.snaps()).toBeLessThan(50);
  });
  it('an error in the run is passed on', async () => {
    const run = { ...fakeRun(5, 0), advance: () => { throw new Error('broken'); } };
    await expect(playTryRun(run, () => {}, () => true)).rejects.toThrow('broken');
  });
});
