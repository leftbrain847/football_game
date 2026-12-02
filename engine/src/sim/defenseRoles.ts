import type { ResolvedConfig } from '../config/game';
import type { PlayState, Stone } from './state';

/** A deep defender lined up past the midpoint of the underneath and deep zone depths. */
export const isDeep = (d: Stone, losY: number, config: ResolvedConfig): boolean =>
  d.home.y - losY > (config.defense.zone.underneathDepthYds + config.defense.zone.deepDepthYds) / 2;

/** How late this defender sees a throw, and how far from it he'll break on it. */
export function ballBreakFor(d: Stone, state: Pick<PlayState, 'losY'>, config: ResolvedConfig): { reactMs: number; rangeYds: number } {
  const b = config.defense.ballBreak;
  return isDeep(d, state.losY, config)
    ? { reactMs: b.deepReactMs, rangeYds: b.deepRangeYds }
    : { reactMs: b.underneathReactMs, rangeYds: b.underneathRangeYds };
}

/** The longest any defender looks back (observations older than this can be dropped). */
export const longestReactMs = (config: ResolvedConfig): number =>
  Math.max(config.defense.reactionDelayMs, config.defense.ballBreak.underneathReactMs, config.defense.ballBreak.deepReactMs);
