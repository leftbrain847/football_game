/**
 * The d-pad after the whistle (J, 2026-12-21; docs/decisions/after_whistle_pad.md): up pressed repeatedly goes to the
 * hurry-up (your last play lined up at once), down repeatedly spikes the ball. Here: what is on offer, and the counting
 * of presses. Pure: no DOM, no clock (times are the caller's, ms). The screen does the rest (screen.ts `rush`).
 */
import type { PadDirection } from './pad_plays';

export type RushKind = 'hurry' | 'spike';

export interface AfterWhistleConfig {
  /** Presses the same way that ask for it. */
  presses: number;
  /** Each press must land within this long of the one before, ms. */
  windowMs: number;
  /** A press landing this soon after the whistle doesn't count: a carry move tapped as the play died, ms. */
  graceMs: number;
  /**
   * A thumb still mashing a carry move when the whistle goes counts for nothing until it pauses this long, ms.
   */
  carryPauseMs: number;
  /** Presses during the play, each within `carryPauseMs` of the last, that make it mashing (one move on its own is not). */
  carryPresses: number;
  /** Mashed on past what it asked for: more presses the same way, each this soon after the last, change nothing at the line, ms. */
  tailMs: number;
  /** Keys for up and down (`KeyboardEvent.key`, lower case). */
  keys: Record<RushKind, string[]>;
  /** The words by the d-pad's up and down arms while each is on offer. */
  labels: Record<RushKind, string>;
  words: {
    /** Asked to spike on the last down, or with the clock already stopped. */
    lastDown: string;
    stopped: string;
    /** The spike's banner. */
    spiked: string;
    spikedDetail: string;
  };
}

export const DEFAULT_AFTER_WHISTLE: AfterWhistleConfig = {
  presses: 2,
  windowMs: 900,
  graceMs: 300,
  carryPauseMs: 450,
  carryPresses: 2,
  tailMs: 600,
  keys: { hurry: ['arrowup'], spike: ['arrowdown'] },
  labels: { hurry: 'Hurry', spike: 'Spike' },
  words: {
    lastDown: 'No spike on the last down: it would turn the ball over',
    stopped: 'No spike: the clock is already stopped',
    spiked: 'Spiked it',
    spikedDetail: 'The clock stops',
  },
};

export interface RushFacts {
  /** A snap you played on offense is over, its result still up. */
  over: boolean;
  /** The hurry-up can be used for the next snap (session.ts `canHurry`: a clocked game, your ball again, no try waiting). */
  canHurry: boolean;
  clockRuns: boolean;
  /** The next down is the last of the series. */
  lastDown: boolean;
}

/** What is on offer now; `noSpike`: why not, when only the spike isn't. */
export function rushOffer(f: RushFacts, c: AfterWhistleConfig = DEFAULT_AFTER_WHISTLE): { hurry: boolean; spike: boolean; noSpike: string | null } {
  if (!f.over || !f.canHurry) return { hurry: false, spike: false, noSpike: null };
  const noSpike = f.lastDown ? c.words.lastDown : !f.clockRuns ? c.words.stopped : null;
  return { hurry: true, spike: noSpike === null, noSpike };
}

/** What a way on the d-pad asks for after the whistle: up and its diagonals, down and its diagonals, else nothing. */
export const rushWay = (way: PadDirection): RushKind | null => (way.startsWith('up') ? 'hurry' : way.startsWith('down') ? 'spike' : null);

/** What a key asks for. */
export const rushKey = (key: string, c: AfterWhistleConfig = DEFAULT_AFTER_WHISTLE): RushKind | null => (c.keys.hurry.includes(key) ? 'hurry' : c.keys.spike.includes(key) ? 'spike' : null);

/** The presses so far, one way; `at`: when the last one landed. */
export interface RushCount { kind: RushKind; n: number; at: number }

/** A press that landed at `at`: the count after it, and what it fires once there are enough. */
export function countRush(count: RushCount | null, kind: RushKind, at: number, whistledAt: number, c: AfterWhistleConfig = DEFAULT_AFTER_WHISTLE): { count: RushCount | null; fired: RushKind | null } {
  if (at - whistledAt < c.graceMs) return { count, fired: null };
  const n = rushCounting(count, at, c) && count!.kind === kind ? count!.n + 1 : 1;
  return n >= c.presses ? { count: null, fired: kind } : { count: { kind, n, at }, fired: null };
}

/** Carry moves pressed in a run during the play: how many, and when the last landed. */
export interface CarryRun { n: number; at: number }

/** A carry move pressed at `at`: on with the run, or a new one after a pause. */
export const carryOn = (run: CarryRun | null, at: number, c: AfterWhistleConfig = DEFAULT_AFTER_WHISTLE): CarryRun => ({ n: run && at - run.at < c.carryPauseMs ? run.n + 1 : 1, at });

/** A press after the whistle at `at` is still that mashing (then the caller moves the run on): it counts for nothing. */
export const stillCarrying = (run: CarryRun | null, at: number, c: AfterWhistleConfig = DEFAULT_AFTER_WHISTLE): boolean => run !== null && run.n >= c.carryPresses && at - run.at < c.carryPauseMs;

/** A press at `at` is only the end of the mashing that brought the hurry-up (`tail`: its way and last press). */
export const inTail = (tail: { kind: RushKind; at: number } | null, kind: RushKind | null, at: number, c: AfterWhistleConfig = DEFAULT_AFTER_WHISTLE): boolean => tail !== null && tail.kind === kind && at - tail.at < c.tailMs;

/** Another press would still add to the count (the result stays up for it). */
export const rushCounting = (count: RushCount | null, now: number, c: AfterWhistleConfig = DEFAULT_AFTER_WHISTLE): boolean => count !== null && now - count.at <= c.windowMs;
