import { describe, expect, it } from 'vitest';
import { canWake, holdWake, setWakeWanted, wakeWanted, type WakeHost } from '../../src/client/wake_lock';

const host = (withLock = true) => {
  const listeners = new Set<() => void>(), store = new Map<string, string>();
  let requests = 0, vis: DocumentVisibilityState = 'visible';
  const sentinels: { released: boolean; release(): Promise<void> }[] = [];
  const h: WakeHost = {
    nav: withLock ? { wakeLock: { request: async () => { requests++; const s = { released: false, release: async () => { s.released = true; } }; sentinels.push(s); return s; } } } : {},
    doc: { get visibilityState() { return vis; }, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f) } as unknown as WakeHost['doc'],
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
  };
  return { h, listeners, sentinels, requests: () => requests, set: (v: DocumentVisibilityState) => { vis = v; for (const f of listeners) f(); } };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('keeping the screen on while simming', () => {
  it('is feature-detected and remembered', () => {
    expect(canWake(host(false).h)).toBe(false);
    const t = host();
    expect(canWake(t.h)).toBe(true);
    expect(wakeWanted(t.h)).toBe(false);
    setWakeWanted(true, t.h);
    expect(wakeWanted(t.h)).toBe(true);
  });

  it('asks again when the page comes back (the browser drops it when hidden) and lets go on release', async () => {
    const t = host(), hold = holdWake(t.h);
    await tick();
    expect(hold.held).toBe(true);
    t.sentinels[0]!.released = true; // hidden: the browser releases it
    t.set('hidden');
    await tick();
    expect(t.requests()).toBe(1);
    t.set('visible');
    await tick();
    expect(t.requests()).toBe(2);
    expect(hold.held).toBe(true);
    hold.release();
    await tick();
    expect(t.sentinels[1]!.released).toBe(true);
    expect(t.listeners.size).toBe(0);
  });

  it('without the API nothing happens and nothing throws', () => {
    const hold = holdWake(host(false).h);
    expect(hold.held).toBe(false);
    hold.release();
  });
});
