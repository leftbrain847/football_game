/**
 * The game screen's score bug, TV style (J, 2026-12-11: "shrink the score bug … and make it transparent during the
 * plays; the TV example shows what the player needs"). One compact row: logo · abbreviation · score (and that team's
 * timeouts as pips under it) | down and distance · ball on | quarter and clock | score · abbreviation · logo. Pure:
 * the clock's parts for the bug, the pips, and the bug's sizes. The DOM side is src/client/game/hud.ts (`Hud.score`,
 * `Hud.setSituation`) and game.css (`.hud-bug`), whose numbers test/game/score_bug.test.ts holds to these.
 */
import { scoreboard, type GameClock, type ResolvedConfig, type SeriesState, type Team } from '../../engine/src';
import { downAndDistance } from './frame';
import type { GameState } from './session';

export interface ScoreBugConfig {
  /** The bug's background opacity between plays: translucent always (the field shows through it). */
  restBgAlpha: number;
  /** Type size of everything on the bug but the scores, px (upright: `upright.textPx`). */
  textPx: number;
  /** Type size of the scores, px. */
  scorePx: number;
  /** Team logo, px. */
  logoPx: number;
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
  /** Held sideways: the least gap between the bug and a control beside it (Change play, Hike, the pad, the stick) or the screen's edge past the safe area, px. */
  clearPx: number;
  /** Upright (and the tutorial's or a rep's line held sideways): room kept each side of the top-centre bug for the corner buttons, px. */
  sideReservePx: { upright: number; sideways: number };
  /**
   * When the row doesn't fit, what goes first, then next (J's rule via review, 2026-12-11): the ball's spot, then the
   * logos (the names and colour bars stay), then the hurry-up's word becomes `hurryMark`. Down and distance, the scores
   * and the clock always show in full; anything dropped stays for a screen reader.
   */
  dropOrder: BugDrop[];
  /** The hurry-up's short mark. */
  hurryMark: string;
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
  heightPx: 28,
  pipW: 7,
  pipH: 2,
  pipGap: 2,
  maxWidthShare: 0.48,
  bottomPx: 10,
  liftPx: 62,
  clearPx: 8,
  sideReservePx: { upright: 58, sideways: 164 },
  dropOrder: ['spot', 'logos', 'hurry'],
  hurryMark: 'HU',
  upright: { textPx: 10, scorePx: 14, logoPx: 16 },
  narrow: { belowPx: 380, textPx: 9, scorePx: 13 },
};

/** The clock's parts on the bug: period and time (and the hurry-up's word), and each side's timeouts left of `max`. */
export interface BugClock {
  /** Period and time: "Q2 3:41", "OT 4:12", "OT2 0:37". */
  time: string;
  /** Your hurry-up's word while it's on, else null. */
  hurry: string | null;
  /** Timeouts left, [home, away] (yours first, as `clockWords`). */
  timeouts: [number, number];
  /** Pips per side: the half's timeouts, overtime's in overtime (or more, if a side somehow holds more). */
  max: number;
}

/** The bug's clock for a clocked game (the same facts as `clockWords`, apart, so the timeouts can be pips). */
export function bugClock(series: SeriesState, clock: GameClock, cfg: ResolvedConfig, hurry: string | null = null): BugClock {
  const b = scoreboard(series, clock, cfg);
  const timeouts: [number, number] = [b.timeouts[0] ?? 0, b.timeouts[1] ?? 0];
  const per = clock.quarter > cfg.clock.quarters ? cfg.clock.overtime.timeouts : cfg.clock.timeoutsPerHalf;
  return { time: `${b.period} ${b.clock}`, hurry, timeouts, max: Math.max(per, timeouts[0], timeouts[1]) };
}

/** Something the bug can give up when its row is too wide (`ScoreBugConfig.dropOrder`). */
export type BugDrop = 'spot' | 'logos' | 'hurry';

/**
 * The drops to make: the fewest from the front of `order` with which the row `fits` (measured by the caller). `over`:
 * even with all of them it doesn't, so the bug may go past its widest rather than cut what must show in full.
 */
export function bugDrops(order: readonly BugDrop[], fits: (drops: readonly BugDrop[]) => boolean): { drops: BugDrop[]; over: boolean } {
  for (let n = 0; n <= order.length; n++) {
    const drops = order.slice(0, n);
    if (fits(drops)) return { drops, over: false };
  }
  return { drops: [...order], over: true };
}

/**
 * Fit, then place, until the place holds (at most `maxPasses` fits): placing can narrow the bug, which can drop more,
 * which changes its width, so the last step is always a place made with the width of the last fit. `place` returns
 * whether it changed anything. Returns the fits made.
 */
export function settleBug(fit: () => void, place: () => boolean, maxPasses = 3): number {
  let n = 0;
  do {
    fit();
    n++;
  } while (place() && n < maxPasses);
  return n;
}

/** A span across the screen (px). */
export interface Span {
  left: number;
  right: number;
}

/**
 * Held sideways: where the bottom bug goes. `blocked`: what sits in its band (the bottom controls, the pad and the
 * stick), each kept `clearPx` away; `edge`: the safe area's left and right insets. The bug stays centred on the screen
 * if it fits there, else moves along the free stretch holding the centre (or the widest) toward the centre. Returns
 * its left edge and the most it may be wide there.
 */
export function placeBug(screenW: number, bugW: number, edge: Span, blocked: readonly Span[], cfg: ScoreBugConfig = DEFAULT_SCORE_BUG): { left: number; maxWidth: number } {
  const lo = edge.left + cfg.clearPx, hi = screenW - edge.right - cfg.clearPx;
  const cuts = blocked.map((b) => ({ left: b.left - cfg.clearPx, right: b.right + cfg.clearPx })).filter((b) => b.right > lo && b.left < hi).sort((a, b) => a.left - b.left);
  const free: Span[] = [];
  let at = lo;
  for (const c of cuts) {
    if (c.left > at) free.push({ left: at, right: c.left });
    at = Math.max(at, c.right);
  }
  if (at < hi) free.push({ left: at, right: hi });
  if (!free.length) return { left: lo, maxWidth: Math.max(0, hi - lo) };
  const mid = screenW / 2;
  const width = (s: Span) => s.right - s.left;
  const fitting = free.filter((s) => width(s) >= bugW);
  // Nearest to the centre among those it fits in; else the widest.
  const dist = (s: Span) => (mid < s.left ? s.left - mid : mid > s.right ? mid - s.right : 0);
  const pick = fitting.length ? fitting.reduce((a, b) => (dist(b) < dist(a) ? b : a)) : free.reduce((a, b) => (width(b) > width(a) ? b : a));
  const w = Math.min(bugW, width(pick));
  const left = Math.min(Math.max(mid - w / 2, pick.left), pick.right - w);
  return { left, maxWidth: width(pick) };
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

/**
 * Whose ball the bug marks and the down it shows. While a try waits or is on the field it is the scorer's ball, on no
 * down: the drive already holds the kickoff to come, or the try's spot, and "1st & 10" there told the wrong side's story.
 */
export function bugDown(g: Pick<GameState, 'series' | 'try'>): { offense: Team; line: string; spot: boolean } {
  const d = g.series.drive;
  if (g.try) return { offense: g.try.team, line: 'Try', spot: false };
  return { offense: d.offense, line: downAndDistance(d.down, d.distance, d.yardsToGoal), spot: true };
}
