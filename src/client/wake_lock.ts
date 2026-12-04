/**
 * Keep the screen on while the league sims (the Screen Wake Lock API, feature-detected). Browsers stop or freeze a
 * page that is hidden or whose screen sleeps (iOS suspends it; Chrome throttles, then freezes background tabs), so a
 * long sim only runs while the page is showing. The sim saves after every week and picks up where it stopped either
 * way; this only keeps it going while the phone sits on the table. The lock is released whenever the page is hidden,
 * so it's asked for again on return. Opt-in, remembered on the device.
 */
export const WAKE_KEY = 'football-game.wake.v1';

interface Sentinel { released: boolean; release(): Promise<void>; addEventListener?(t: 'release', f: () => void): void }
interface WakeNav { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } }

export interface WakeHost {
  nav: WakeNav | undefined;
  doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> | undefined;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
}

const browserHost = (): WakeHost => ({
  nav: typeof navigator === 'undefined' ? undefined : (navigator as unknown as WakeNav),
  doc: typeof document === 'undefined' ? undefined : document,
  storage: (() => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } })(),
});

/** The browser can keep the screen on. */
export const canWake = (h: WakeHost = browserHost()): boolean => typeof h.nav?.wakeLock?.request === 'function';

export const wakeWanted = (h: WakeHost = browserHost()): boolean => { try { return h.storage?.getItem(WAKE_KEY) === '1'; } catch { return false; } };
export const setWakeWanted = (on: boolean, h: WakeHost = browserHost()): void => { try { h.storage?.setItem(WAKE_KEY, on ? '1' : '0'); } catch { /* not kept: fine */ } };

export interface WakeHold { release(): void; readonly held: boolean }

/** Hold the screen on until `release` (asked again each time the page comes back). Never throws: no lock, no harm. */
export function holdWake(h: WakeHost = browserHost()): WakeHold {
  let sentinel: Sentinel | null = null, done = false;
  const ask = (): void => {
    if (done || !canWake(h) || h.doc?.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
    h.nav!.wakeLock!.request('screen').then((s) => { if (done) void s.release().catch(() => undefined); else sentinel = s; }, () => { sentinel = null; });
  };
  const onShow = (): void => { if (h.doc?.visibilityState === 'visible') ask(); };
  h.doc?.addEventListener('visibilitychange', onShow);
  ask();
  return {
    get held() { return !!sentinel && !sentinel.released; },
    release() {
      done = true;
      h.doc?.removeEventListener('visibilitychange', onShow);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => undefined);
      sentinel = null;
    },
  };
}
