/** Which kicks you can call now, in words, with the engine's own odds (lane KI); and the fourth-down call for a team with no staff. */
import { callContext, fieldGoalDistance, fourthDownCall, kickChance, type Kicker, type ResolvedConfig } from '../../../engine/src';
import type { AiCaller, GameState } from '../session';

export interface OfferConfig {
  /** On an earlier down the kicks are offered too with this long or less left in a half, in seconds. */
  lateSeconds: number;
  /** A field goal is offered when it is at least this likely; a punt from at least this far out, in yards to the goal. */
  minChance: number;
  puntFromYds: number;
}

export const DEFAULT_OFFER: OfferConfig = { lateSeconds: 45, minChance: 0.02, puntFromYds: 30 };

export interface KickOffer { call: 'punt' | 'fieldGoal'; label: string; detail: string }

/** The kicks on offer to the team with the ball: on its last down, and late in a half on any. */
export function kickOffers(g: GameState, cfg: ResolvedConfig, kicker: Kicker = {}, c: OfferConfig = DEFAULT_OFFER): KickOffer[] {
  const d = g.series.drive;
  if (g.over || g.try) return [];
  const last = d.down >= cfg.sport.series.downsPerSeries;
  const half = !!g.clock && (g.clock.quarter % 2 === 0 || g.clock.quarter > cfg.clock.quarters) && g.clock.secondsLeft <= c.lateSeconds;
  if (!last && !half) return [];
  const out: KickOffer[] = [];
  const yds = fieldGoalDistance(d.yardsToGoal, cfg), p = kickChance(yds, cfg, kicker);
  if (p >= c.minChance) out.push({ call: 'fieldGoal', label: 'Field goal', detail: `${Math.round(yds)} yd · ${Math.round(p * 100)}%` });
  if (last && d.yardsToGoal >= c.puntFromYds) out.push({ call: 'punt', label: 'Punt', detail: '' });
  return out;
}

/** Fourth down for a team with no staff (quick play): the engine's own chart. */
export const ENGINE_FOURTH: Pick<AiCaller, 'fourth'> = {
  fourth: (g, cfg) => fourthDownCall(g.series, cfg, g.clock ? callContext(g.clock, cfg) : undefined),
};
