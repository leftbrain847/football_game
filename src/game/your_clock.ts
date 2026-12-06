/**
 * Your own clock in a clocked game (J, 2026-12-06): your Timeout and your Hurry-up. The clock itself is session.ts's
 * (`yourTimeout`, `setHurry`, `betweenSnaps`); this holds the settings, the words and the hurry-up's quick calls.
 * Pure: no DOM.
 */
import type { PlayRecord } from './session';

export interface YourClockConfig {
  /** Keys (`KeyboardEvent.key`, lower case) while a picker is up: call a timeout, turn the hurry-up on or off. */
  keys: { timeout: string[]; hurry: string[] };
  /** How many of your recent calls the hurry-up's quick row offers (newest first, each play once). */
  quickCalls: number;
  words: {
    timeout: string;
    hurryOn: string;
    hurryOff: string;
    /** On the situation line while the hurry-up is on. */
    hurryLine: string;
    /** The quick row's heading. */
    quickHead: string;
    /** The callout when you call a timeout. */
    timeoutCalled: string;
    /** The callout when the hurry-up goes on. */
    hurryCalled: string;
  };
}

export const DEFAULT_YOUR_CLOCK: YourClockConfig = {
  keys: { timeout: ['o'], hurry: ['h'] },
  quickCalls: 3,
  words: {
    timeout: 'Timeout',
    hurryOn: 'Hurry-up',
    hurryOff: 'Hurry-up on',
    hurryLine: 'Hurry-up',
    quickHead: 'No huddle',
    timeoutCalled: 'Timeout: the clock stops',
    hurryCalled: 'No huddle: snap it fast',
  },
};

/**
 * The hurry-up's quick calls: your most recent plays on offense, newest first, each once, only ones you can still call
 * (`callable`), at most `n`. Your last call comes first.
 */
export function quickCalls(log: readonly PlayRecord[], callable: (playId: string) => boolean, n = DEFAULT_YOUR_CLOCK.quickCalls): string[] {
  const out: string[] = [];
  for (let i = log.length - 1; i >= 0 && out.length < n; i--) {
    const r = log[i]!;
    if (r.offense !== 0 || out.includes(r.playId) || !callable(r.playId)) continue;
    out.push(r.playId);
  }
  return out;
}

/** The timeout button's label: "Timeout (2)" with the ones you have left. */
export const timeoutLabel = (left: number, c: YourClockConfig = DEFAULT_YOUR_CLOCK): string => `${c.words.timeout} (${left})`;
