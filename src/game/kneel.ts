/**
 * Your kneel (docs/decisions/kneel_and_spike.md): when your picker's runs offer it, and what it says it will do, worked
 * out on the game's own clock. Pure.
 */
import { secondsLeftInGame, secondsLeftInHalf, type ResolvedConfig } from '../../engine/src';
import { kneelsToEnd } from '../league/adapt/late';
import type { GameState } from './session';

export interface KneelConfig {
  /** Offered with a lead this late in the game, and to anyone this late in the first half, s. */
  aheadWithinSeconds: number;
  halfWithinSeconds: number;
  words: {
    label: string;
    /** `n` kneels end the game (you win) or the half, whatever timeouts they have. */
    wins: (n: number) => string;
    half: (n: number) => string;
    /** It doesn't end anything by itself. */
    costs: string;
    lastDown: string;
    hike: string;
  };
}

export const DEFAULT_KNEEL: KneelConfig = {
  aheadWithinSeconds: 240,
  halfWithinSeconds: 120,
  words: {
    label: 'Kneel',
    wins: (n) => (n === 1 ? 'Wins it now' : `Wins it in ${n}`),
    half: (n) => (n === 1 ? 'Ends the half' : `Half ends in ${n}`),
    costs: 'Clock runs',
    lastDown: 'Their ball next',
    hike: 'Kneel · tap HIKE',
  },
};

/** The kneel on your picker now, with its line of what it does; null: not offered. */
export function kneelOffer(g: GameState, cfg: ResolvedConfig, c: KneelConfig = DEFAULT_KNEEL): { note: string } | null {
  const { clock, series } = g, d = series.drive;
  if (!clock || clock.phase === 'final' || g.try || d.offense !== 0) return null;
  const second = clock.quarter > Math.ceil(cfg.clock.quarters / 2), ahead = series.score[0] > series.score[1];
  if (second ? !ahead || secondsLeftInGame(clock, cfg) > c.aheadWithinSeconds : secondsLeftInHalf(clock, cfg) > c.halfWithinSeconds) return null;
  // On his own goal line it would be two points to them.
  if (d.yardsToGoal + cfg.clockPlays.depthYds >= cfg.sport.field.lengthYds) return null;
  const n = kneelsToEnd(series, clock, cfg), W = c.words;
  return { note: n !== null ? (second ? W.wins(n) : W.half(n)) : d.down >= cfg.sport.series.downsPerSeries ? W.lastDown : W.costs };
}
