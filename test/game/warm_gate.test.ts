import { describe, expect, it } from 'vitest';
import { DEFAULT_WARM, DEFAULT_WARM_GATE, warmBeforeSnap, type WarmGateDeps } from '../../src/game/warm';

/** A fake clock and page: `wait` moves the clock, so nothing real is scheduled. */
function rig(over: Partial<WarmGateDeps<string, string>> = {}, jobMs = 10) {
  let t = 0, waits = 0;
  const log: string[] = [];
  const first = Array.from({ length: 5 }, (_, i) => () => { t += jobMs; log.push('gear' + i); });
  const other = Array.from({ length: 50 }, (_, i) => () => { t += jobMs; log.push('roster' + i); });
  const deps: WarmGateDeps<string, string> = {
    now: () => t,
    wait: async (ms) => { waits++; t += ms; },
    load: async () => { log.push('load'); return 'kit'; },
    fieldReady: () => true,
    jobsFor: () => ({ jobs: first, teams: 'teams' }),
    compile: async () => { log.push('compile'); },
    swap: () => { log.push('swap'); },
    roster: () => ({ must: other.slice(0, 3), rest: other.slice(3) }),
    progress: () => {},
    stopped: () => false,
    ...over,
  };
  return { deps, log, first, other, waits: () => waits, at: () => t };
}

describe('warmBeforeSnap', () => {
  it('does load, gear, shader link, swap, roster in that order and leaves nothing to run afterwards', async () => {
    const r = rig();
    expect(await warmBeforeSnap(r.deps)).toBe('ready');
    const i = (s: string) => r.log.indexOf(s);
    expect(r.log[0]).toBe('load');
    expect(i('gear4')).toBeLessThan(i('compile'));
    expect(i('compile')).toBeLessThan(i('swap'));
    expect(i('swap')).toBeLessThan(i('roster0'));
    expect(r.first).toHaveLength(0);
    // Once it has resolved nothing waits or runs again (no idle slice is left for the plays).
    const waitsDone = r.waits(), logDone = r.log.length;
    await new Promise((res) => setTimeout(res, 20));
    expect(r.waits()).toBe(waitsDone);
    expect(r.log.length).toBe(logDone);
  });

  it('keeps each slice within the gate slice length', async () => {
    const r = rig({}, 25);
    const slices: number[] = [];
    let last = 0;
    r.deps.wait = async (ms) => { slices.push(r.at() - last); last = r.at() + ms; };
    await warmBeforeSnap(r.deps);
    // Two 25 ms jobs reach the 40 ms slice: no slice runs a third.
    expect(Math.max(...slices.slice(0, 3))).toBeLessThanOrEqual(DEFAULT_WARM_GATE.sliceMs + 25);
  });

  it('stops the roster at its time budget but always finishes the first play', async () => {
    const r = rig({}, 10);
    const cfg = { ...DEFAULT_WARM_GATE, rosterMaxMs: 100 };
    expect(await warmBeforeSnap(r.deps, cfg)).toBe('ready');
    expect(r.log.filter((x) => x.startsWith('gear'))).toHaveLength(5);
    const done = r.log.filter((x) => x.startsWith('roster')).length;
    expect(done).toBeGreaterThan(3);
    expect(done).toBeLessThan(50);
  });

  it('plays with the stand-ins when the real players are late or fail, and swaps nothing', async () => {
    const late = rig({ load: () => new Promise<string>(() => {}) });
    expect(await warmBeforeSnap(late.deps)).toBe('stand_in');
    expect(late.log).not.toContain('swap');
    const fail = rig({ load: async () => { throw new Error('offline'); } });
    expect(await warmBeforeSnap(fail.deps)).toBe('stand_in');
    expect(fail.log).not.toContain('swap');
  });

  it('waits for the field to have drawn, and gives up when the screen is left', async () => {
    let frames = 0;
    const r = rig({ fieldReady: () => ++frames > 3 });
    expect(await warmBeforeSnap(r.deps, DEFAULT_WARM_GATE, DEFAULT_WARM)).toBe('ready');
    const left = rig({ stopped: () => true });
    expect(await warmBeforeSnap(left.deps)).toBe('stand_in');
    expect(left.log).not.toContain('swap');
  });

  it('never cuts the must-have roster bodies, whatever the budget, and cuts only the rest', async () => {
    const r = rig({}, 10);
    expect(await warmBeforeSnap(r.deps, { ...DEFAULT_WARM_GATE, rosterMaxMs: 0 })).toBe('ready');
    expect(r.log.filter((x) => x.startsWith('roster'))).toEqual(['roster0', 'roster1', 'roster2']);
  });

  it('opens after compileWaitMs when the shader link never settles, and still swaps', async () => {
    const r = rig({ compile: () => new Promise<void>(() => {}) });
    expect(await warmBeforeSnap(r.deps, { ...DEFAULT_WARM_GATE, compileWaitMs: 500 })).toBe('ready');
    expect(r.log).toContain('swap');
    expect(r.at()).toBeLessThan(2000);
  });

  it('can be left while the shader link hangs', async () => {
    let left = false;
    const r = rig({ compile: () => new Promise<void>(() => {}), stopped: () => left });
    const orig = r.deps.wait;
    r.deps.wait = async (ms) => { if (r.at() > 200) left = true; return orig(ms); };
    expect(await warmBeforeSnap(r.deps, { ...DEFAULT_WARM_GATE, compileWaitMs: 60000 })).toBe('stand_in');
    expect(r.log).not.toContain('swap');
  });

  it('counts progress across every stage and ends at the total', async () => {
    const r = rig();
    const seen: [number, number][] = [];
    r.deps.progress = (d, t) => seen.push([d, t]);
    await warmBeforeSnap(r.deps, { ...DEFAULT_WARM_GATE, rosterMaxMs: 6000 });
    expect(new Set(seen.map((x) => x[1]))).toEqual(new Set([55]));
    expect(seen.map((x) => x[0])).toEqual([...seen.map((x) => x[0])].sort((a, b) => a - b));
  });

  it('with the default roster budget of 0, the rest of the roster is neither run nor counted', async () => {
    expect(DEFAULT_WARM_GATE.rosterMaxMs).toBe(0);
    const r = rig();
    const seen: [number, number][] = [];
    r.deps.progress = (d, t) => seen.push([d, t]);
    await warmBeforeSnap(r.deps);
    const last = seen[seen.length - 1]!;
    expect(last[0]).toBe(last[1]);
    expect(last[1]).toBeLessThan(55);
  });
});
