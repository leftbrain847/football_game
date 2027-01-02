/**
 * Sharper routes (`config.next.mn.breaks`, config/next/mn_breaks.ts): how a receiver comes out of his break, and the lean
 * that sells his stem. Pure functions of the player, his path and the config (never the play's state), so a projected
 * route is the route he runs. Only a route given a `sellYds` at the snap
 * (`sharpRoute`) reads any of it: with the feature off, or on a runner's path, everything moves as before.
 */
import type { ResolvedConfig } from '../../config/game';
import type { SimConfig } from '../../config/sim';
import type { RatedNumber } from '../../config/next/mn_breaks';
import * as det from '../../math/det';
import { clamp, distance, type Vec } from '../../math/vec';
import { ratingDelta, type Rated } from '../ratings';
import type { ActivePath } from '../state';

export const breaksOn = (config: ResolvedConfig): boolean => config.next.mn.enabled && config.next.mn.breaks.enabled;

const rated = (p: Rated, n: RatedNumber, config: ResolvedConfig): number => clamp(n.at + n.perRating * ratingDelta(p, 'routeRunning', config.ratings), n.min, n.max);

/** How he cuts: multipliers on his turn rate and acceleration, and the sim rules with his own speed floor in a cut. */
export interface RouteCut {
  turn: number;
  accel: number;
  sim: SimConfig;
}

/** Per config and ratings object (carried unchanged tick to tick): his cut, worked out once. */
const cuts = new WeakMap<ResolvedConfig, WeakMap<object, RouteCut>>();

/** His cut, once he has reached his first break and is running to the next point of his route; else `null`. */
export function routeCut(p: Rated & { ratings: object }, path: ActivePath, config: ResolvedConfig): RouteCut | null {
  return path.sellYds === undefined || path.index === 0 || path.index >= path.waypoints.length ? null : cutOf(p, config);
}

/** The cut his route running gives him, whenever he makes one. */
export function cutOf(p: Rated & { ratings: object }, config: ResolvedConfig): RouteCut {
  let byRatings = cuts.get(config);
  if (!byRatings) cuts.set(config, (byRatings = new WeakMap()));
  let cut = byRatings.get(p.ratings);
  if (!cut) {
    const C = config.next.mn.breaks.cut;
    cut = { turn: rated(p, C.turn, config), accel: rated(p, C.accel, config), sim: { ...config.sim, cutSpeedFloor: rated(p, C.speedFloor, config) } };
    byRatings.set(p.ratings, cut);
  }
  return cut;
}

/** A break's angle off the stem, 0 to 180 degrees. */
function breakDeg(from: Vec, at: Vec, to: Vec): number {
  const ax = at.x - from.x, ay = at.y - from.y, bx = to.x - at.x, by = to.y - at.y;
  return (Math.abs(det.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180) / Math.PI;
}

/** How far across he leans to sell his stem, signed in the field's frame (0 = nothing to sell, or no room to). */
export function leanOf(p: Rated, path: ActivePath, from: Vec, spotX: number, config: ResolvedConfig): number {
  const S = config.next.mn.breaks.sell;
  const [first, second] = path.waypoints;
  if (!first || !second || first.breakAtMs !== null || second.breakAtMs !== null || second.x === first.x) return 0;
  if (first.y - from.y < S.minStemYds || distance(from, first) <= S.lastYds) return 0;
  if (Math.abs(from.x - spotX) < S.minSplitYds) return 0;
  const deg = breakDeg(from, first, second);
  if (deg < S.minBreakDeg || deg > S.maxBreakDeg) return 0;
  const left = second.x > first.x;
  const room = left ? first.x - S.sidelineYds : config.sport.field.widthYds - S.sidelineYds - first.x;
  const lean = Math.min(rated(p, S.leanYds, config), room);
  return lean <= 0 ? 0 : left ? -lean : lean;
}

/**
 * At the snap: a receiver's route marked as one of ours (`sellYds`), with the lean away from his first break. Worked out
 * from the path as resolved, so a flipped or mirrored route leans the right way.
 */
export const sharpRoute = (p: Rated, path: ActivePath, from: Vec, spotX: number, config: ResolvedConfig): ActivePath => ({ ...path, sellYds: leanOf(p, path, from, spotX, config) });

/** Where he runs to on a stem that sells: beside the break point once he is within `lastYds` of it, else the point itself. */
export function soldPoint(path: ActivePath, index: number, wp: Vec, pos: Vec, lastYds: number): Vec {
  if (index !== 0 || !path.sellYds || distance(pos, wp) > lastYds) return wp;
  return { x: wp.x + path.sellYds, y: wp.y };
}
