/**
 * The game screen's score bug, TV style (J, 2026-12-11: "shrink the score bug … and make it transparent during the
 * plays; the TV example shows what the player needs"). One compact row: logo · abbreviation · score (and that team's
 * timeouts as pips under it) | down and distance · ball on | quarter and clock | score · abbreviation · logo. Pure:
 * the clock's parts for the bug, the pips, and the bug's sizes. The DOM side is src/client/game/hud.ts (`Hud.score`,
 * `Hud.setSituation`) and game.css (`.hud-bug`), whose numbers test/game/score_bug.test.ts holds to these.
 */
import { scoreboard, type GameClock, type ResolvedConfig, type SeriesState } from '../../engine/src';

export interface ScoreBugConfig {
  /** The bug's background opacity between plays: translucent always (the field shows through it). */
  restBgAlpha: number;
  /** Type size of everything on the bug but the scores, px (upright: `upright.textPx`). */
  textPx: number;
  /** Type size of the scores, px. */
  scorePx: number;
  /** Team logo, px (none on a phone upright narrower than `noLogoBelowPx`: no room on one row). */
  logoPx: number;
  /** Below this screen width (px) the logos go. */
  noLogoBelowPx: number;
  /** Height of the bug, px. */
  heightPx: number;
  /** A timeout pip: width × height, px; gap between pips, px. */
  pipW: number;
  pipH: number;
  pipGap: number;
  /** Held sideways: the bug's widest, as a share of the screen's width (the TV bug is ~40%; it is ~43% at 932 px). */
  maxWidthShare: number;
  /** Held sideways: the gap from the bottom edge (over the safe area), px. */
  bottomPx: number;
  /** Held sideways, while a bar of buttons runs along the bottom centre (Watch's row): the bug sits this far up, px. */
  liftPx: number;
  /** Held upright: the bug sits at the top between the corner buttons; smaller type to keep it on one row. */
  upright: { textPx: number; scorePx: number; logoPx: number };
  /** A screen narrower than `belowPx` (an iPhone mini or SE upright): a size down. */
  narrow: { belowPx: number; textPx: number; scorePx: number };
}

export const DEFAULT_SCORE_BUG: ScoreBugConfig = {
  restBgAlpha: 0.72,
  textPx: 11,
  scorePx: 15,
  logoPx: 18,
  noLogoBelowPx: 480,
  heightPx: 28,
  pipW: 7,
  pipH: 2,
  pipGap: 2,
  maxWidthShare: 0.48,
  bottomPx: 10,
  liftPx: 62,
  upright: { textPx: 10, scorePx: 14, logoPx: 16 },
  narrow: { belowPx: 380, textPx: 9, scorePx: 13 },
};

/** The clock's parts on the bug: period and time (and the hurry-up's word), and each side's timeouts left of `max`. */
export interface BugClock {
  /** "Q2 3:41", "OT 4:12", "Final 0:00". */
  time: string;
  /** Your hurry-up's word while it's on, else null. */
  hurry: string | null;
  /** Timeouts left, [home, away] (yours first, as `clockWords`). */
  timeouts: [number, number];
  /** Pips per side: the half's timeouts (or more, if a side somehow holds more). */
  max: number;
}

/** The bug's clock for a clocked game (the same facts as `clockWords`, apart, so the timeouts can be pips). */
export function bugClock(series: SeriesState, clock: GameClock, cfg: ResolvedConfig, hurry: string | null = null): BugClock {
  const b = scoreboard(series, clock, cfg);
  const timeouts: [number, number] = [b.timeouts[0] ?? 0, b.timeouts[1] ?? 0];
  return { time: `${b.period} ${b.clock}`, hurry, timeouts, max: Math.max(cfg.clock.timeoutsPerHalf, timeouts[0], timeouts[1]) };
}

/** One side's pips: `max` of them, the first `left` lit. */
export function timeoutPips(left: number, max: number): boolean[] {
  const n = Math.max(0, Math.floor(max));
  return Array.from({ length: n }, (_, i) => i < left);
}

/** The words a screen reader gets for a side's pips ("3 timeouts left"). */
export function timeoutWords(left: number): string {
  return `${left} timeout${left === 1 ? '' : 's'} left`;
}
