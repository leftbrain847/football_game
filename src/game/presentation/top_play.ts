/** Which snap of those drawn is the one to show again at the half and at the end: scores and turnovers first, then yards and men beaten, more in a close finish. Pure. */
import type { SeriesOutcome, SimEvent } from '../../../engine/src';
import { beatenMen } from './quick_replay';

export interface TopPlayConfig {
  /** What each kind of play is worth, on the scale of a yard gained. */
  touchdown: number;
  turnover: number;
  safety: number;
  beaten: number;
  /** Yards count up to this many. */
  maxYds: number;
  /** In the last `closeS` seconds of regulation or in overtime, within `closePts`: worth this many times as much. */
  close: number;
  closeS: number;
  closePts: number;
  /** Under this there is no top play to offer. */
  min: number;
}

export const DEFAULT_TOP_PLAY: TopPlayConfig = { touchdown: 25, turnover: 28, safety: 24, beaten: 5, maxYds: 60, close: 1.4, closeS: 120, closePts: 8, min: 25 };

export interface TopPlayFacts {
  outcome: SeriesOutcome;
  yards: number;
  events: readonly SimEvent[];
  /** Seconds of the game left when it was played (0 in overtime; null: no clock), and the points between the teams. */
  leftS: number | null;
  margin: number;
}

/** What a snap is worth; a later one must beat it to take its place. */
export function topPlayScore(f: TopPlayFacts, c: TopPlayConfig = DEFAULT_TOP_PLAY): number {
  const turnover = f.outcome === 'interception' || f.outcome === 'fumbleLost';
  const gained = turnover ? 0 : Math.max(0, Math.min(c.maxYds, f.yards));
  const base = gained + (f.outcome === 'touchdown' ? c.touchdown : turnover ? c.turnover : f.outcome === 'safety' ? c.safety : 0) + (turnover ? 0 : beatenMen(f.events) * c.beaten);
  return base * (f.leftS !== null && f.leftS <= c.closeS && f.margin <= c.closePts ? c.close : 1);
}
