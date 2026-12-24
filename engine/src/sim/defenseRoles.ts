import type { ResolvedConfig } from '../config/game';
import type { PlayState, Stone } from './state';
import { ratingFactor } from './ratings';
import { fieldLength } from './field';
import { eyesOn, slowestBreakMs } from './next/cv_eyes';

/** A deep defender lined up past the midpoint of the underneath and deep zone depths. */
export const isDeep = (d: Stone, losY: number, config: ResolvedConfig): boolean =>
  d.home.y - losY > (depthScale(losY, config) * (config.defense.zone.underneathDepthYds + config.defense.zone.deepDepthYds)) / 2;

/** Near the goal the defense plays shallower: its depths past the LOS are scaled by this (`defense.compress`; 1 away from the goal). */
export function depthScale(losY: number, config: ResolvedConfig): number {
  const c = config.defense.compress;
  const room = fieldLength(config.sport) - losY;
  return Math.max(c.minScale, Math.min(1, room / c.roomYds));
}

/** How late this defender sees a throw, and how far from it he'll break on it. */
export function ballBreakFor(d: Stone, state: Pick<PlayState, 'losY'>, config: ResolvedConfig): { reactMs: number; rangeYds: number } {
  const b = config.defense.ballBreak;
  return isDeep(d, state.losY, config)
    ? { reactMs: b.deepReactMs, rangeYds: b.deepRangeYds }
    : { reactMs: b.underneathReactMs, rangeYds: b.underneathRangeYds };
}

/** A defender's reaction delay: the policy's, divided by his awareness factor (a whole number of ms). */
export const reactionDelayOf = (d: Stone, config: ResolvedConfig): number =>
  Math.round(config.defense.reactionDelayMs / ratingFactor(d, 'awareness', config.ratings.effects.awareness, config.ratings));

/** The longest any defender looks back (observations older than this can be dropped). */
export const longestReactMs = (config: ResolvedConfig): number =>
  Math.max(
    eyesOn(config) ? slowestBreakMs(config) : 0,
    Math.ceil(config.defense.reactionDelayMs / Math.max(1e-6, 1 - config.ratings.effects.awareness)),
    config.defense.ballBreak.underneathReactMs,
    config.defense.ballBreak.deepReactMs,
  );
