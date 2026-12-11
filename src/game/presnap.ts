/**
 * Pre-snap control on your ball (J, 2026-12-06: "pre-snap control", the first step toward a console game's line of
 * scrimmage on a phone). Hot routes already exist (tap a receiver, then a route: the engine's `setRoute` input, kept in
 * the play log's `fact_input`); this adds the audible: with the play lined up, a row of up to `audibles` other plays
 * (your coach's suggestions first, then your recent calls) switches the play without going back to the picker.
 * Pure: no DOM.
 */
import type { PlayRecord } from './session';
import { quickCalls } from './your_clock';

export interface PresnapConfig {
  /** How many plays the audible row offers (the coach's suggestions first, then your recent calls, each once). */
  audibles: number;
  words: {
    /** The audible row's heading. */
    audibleHead: string;
    /** The callout when you audible. */
    audibleCalled: string;
    /** The flip button (src/game/flip.ts), in the play picker and at the line: on, your call runs to the other side. */
    flip: string;
    /** The callout when you flip the play at the line, and when you flip it back. */
    flipped: string;
    unflipped: string;
  };
}

export const DEFAULT_PRESNAP: PresnapConfig = {
  audibles: 3,
  words: { audibleHead: 'Audible', audibleCalled: 'Audible!', flip: '⇄ Flip', flipped: 'Flipped!', unflipped: 'Back as drawn' },
};

/**
 * The audible row: `suggested` (the coach's picks for this situation) then your most recent offensive calls from
 * `log`, each play once, never the play lined up now (`current`), only plays you can call (`callable`), at most `n`.
 */
export function audibleCalls(log: readonly PlayRecord[], suggested: readonly string[], current: string, callable: (playId: string) => boolean, n = DEFAULT_PRESNAP.audibles): string[] {
  const out: string[] = [];
  const add = (id: string): void => { if (out.length < n && id !== current && !out.includes(id) && callable(id)) out.push(id); };
  for (const id of suggested) add(id);
  for (const id of quickCalls(log, callable, log.length)) add(id);
  return out;
}

/** The play the audible key `digit` (1-based) picks: only with no receiver picked (then the digits pick his route). */
export function audibleOfKey(list: readonly string[], digit: number | null, receiverPicked: boolean): string | null {
  if (receiverPicked || digit === null) return null;
  return list[digit - 1] ?? null;
}
