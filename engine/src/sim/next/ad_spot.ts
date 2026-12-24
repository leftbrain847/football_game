/**
 * The defense knows the spot (lane AD, docs/decisions/next_ad.md; numbers in config/next/ad_spot.ts): the goal line,
 * the sticks on third and long, a two-minute drill it can sit on, a lead you want to run out. Some of the time it plays
 * the spot instead of its own call. It sees what is on the scoreboard and nothing else. Pure and seeded.
 */
import { COVERAGE_TYPES } from '../../config/defense';
import type { GameConfig, LayeredConfig, ResolvedConfig } from '../../config/game';
import type { AdSpotConfig, AdSpotId } from '../../config/next/ad_spot';
import type { DefenseCall } from '../../config/plays';
import { deepMerge, type DeepPartial } from '../../math/merge';
import { pickWeighted } from '../../math/pickWeighted';
import { drawer } from '../../math/rng';
import type { PlaySetup } from '../createPlay';
import type { Situation } from '../state';
import { adMoved } from './ad_learn';

/** The scoreboard: seconds left in the game (null: no clock), how far ahead the offense is, and whether this is a try after a touchdown. */
export interface AdBoard { secondsLeft: number | null; lead: number; try?: boolean }

/** The spot this snap is, or null: an ordinary one. `lateSeconds`: when the game's own clock rules call it late. */
export function adSpotOf(s: Situation, board: AdBoard, C: AdSpotConfig, lateSeconds: number): AdSpotId | null {
  if (!C.enabled) return null;
  if (s.yardsToGoal <= C.goalYds) return 'goal';
  // A try is one untimed snap: no sticks and no clock.
  if (board.try) return null;
  const P = C.prevent, left = board.secondsLeft, late = (share: number) => left !== null && left <= share * lateSeconds, behind = -board.lead;
  const short = s.distance < P.minDistance || (behind <= P.fieldGoal.points && s.yardsToGoal <= P.fieldGoal.yardsToGoal);
  if (behind > 0 && behind <= P.scores && late(P.lateShare) && s.yardsToGoal >= P.minYardsToGoal && !short) return 'prevent';
  if (s.down >= C.sticks.fromDown && s.distance >= C.sticks.minDistance) return 'sticks';
  return board.lead > 0 && board.lead <= C.killClock.scores && late(C.killClock.lateShare) ? 'killClock' : null;
}

/** The spot it plays on this snap and its call, or null: its own call stands. The package stays the coordinator's. */
export function adSpotCall(s: Situation, board: AdBoard, base: Pick<GameConfig, 'defenseCaller' | 'clock'>, C: AdSpotConfig, call: DefenseCall, seed: number): { spot: AdSpotId; call: DefenseCall } | null {
  const spot = adSpotOf(s, board, C, base.clock.ai.lateSeconds), rand = drawer((seed ^ C.salt) >>> 0);
  if (!spot || rand() >= C.rules[spot].chance) return null;
  const R = C.rules[spot], coverage = pickWeighted(COVERAGE_TYPES.filter((c) => (R.calls[c] ?? 0) > 0), (c) => R.calls[c] ?? 0, rand()) ?? call.coverage;
  return { spot, call: { packageId: call.packageId, coverage, blitzers: rand() < R.blitz ? Math.max(1, base.defenseCaller.blitzers) : 0 } };
}

/** How it plays the spot, as a layer on the snap's config (null: just the call). */
export function adSpotLayer(spot: AdSpotId, config: ResolvedConfig, setup: PlaySetup): DeepPartial<LayeredConfig> | null {
  const C = config.next.ad.spot;
  let out = adMoved(config, C.rules[spot].moves, 1);
  if (spot === 'sticks') out = deepMerge(out, { defense: { zone: { underneathDepthYds: Math.min(C.sticks.maxDepthYds, setup.distance - C.sticks.shortYds) } } });
  return Object.keys(out).length ? out : null;
}
