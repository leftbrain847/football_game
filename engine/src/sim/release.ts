/**
 * A receiver's release off the line (decision `release`, config/learning.ts; `routes.release`): straight into his stem,
 * or a stutter at the line that may make a man defender bite. Called once at the snap on a pass the engine's QB throws.
 */
import type { ResolvedConfig } from '../config/game';
import type { Tendencies } from '../config/learning';
import { decisionOf, learnedOdds, pickOption, sideDraw } from './learning';
import { ratingDelta } from './ratings';
import { driven, isReceiver, type PlayState, type Stone } from './state';

/** The release odds for one receiver (decision `release` order: stem, stutter) from the model's stem and his record. */
export function releaseOdds(config: ResolvedConfig, record?: Tendencies): number[] {
  return learnedOdds('release', config.routes.release, record);
}

/**
 * At the snap: each receiver running a route calls his release (a side draw each: no roll spent), written down as his
 * `release` decision; a stutter holds his route `holdMs`. Off, a run, or a person's QB: the state as it was.
 */
export function callReleases(state: PlayState, config: ResolvedConfig): PlayState {
  const R = config.routes.release;
  if (!R.enabled || state.call.type !== 'pass' || config.qb.policy === 'player') return state;
  let decisions = state.decisions;
  let changed = false;
  const disks = state.disks.map((d): Stone => {
    if (!isReceiver(d) || d.path?.kind !== 'route' || decisionOf({ decisions }, d.id, 'release') >= 0) return d;
    const option = pickOption(releaseOdds(config, state.tendencies?.[d.id]), sideDraw(state.rng, d.id, 'release'));
    decisions = [...(decisions ?? []), [d.id, 'release', option]];
    if (option !== 1) return d;
    changed = true;
    const until = d.path.startMs + R.holdMs;
    return { ...d, path: { ...d.path, startMs: until, holdUntilMs: until } };
  });
  return { ...state, ...(changed ? { disks } : {}), ...(decisions ? { decisions } : {}) };
}

/** The chance a man defender bites on this receiver's stutter. */
export function biteChance(receiver: Stone, defender: Stone, config: ResolvedConfig): number {
  const B = config.routes.release.bite;
  const c = B.chance + B.perRouteRunning * ratingDelta(receiver, 'routeRunning', config.ratings) - B.perCoverage * ratingDelta(defender, 'coverage', config.ratings);
  return Math.max(0, Math.min(1, c));
}

/**
 * Each tick: a stutter whose hold is over goes, and each man defender on him (not the person's) may bite (a side draw)
 * and stumble `bite.stumbleMs`. Nobody holding: the state as it was.
 */
export function releaseTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (!state.disks.some((d) => d.path?.holdUntilMs !== undefined && state.timeMs >= d.path.holdUntilMs)) return state;
  const B = config.routes.release.bite;
  const assignments = state.defense.assignments ?? {};
  let disks = state.disks;
  for (const r of state.disks) {
    const hold = r.path?.holdUntilMs;
    if (hold === undefined || state.timeMs < hold || !r.path) continue;
    const { holdUntilMs: _, ...path } = r.path;
    disks = disks.map((d) => (d.id === r.id ? { ...d, path } : d));
    for (const [id, a] of Object.entries(assignments)) {
      if (a.type !== 'man' || a.targetId !== r.id || driven(state, id)) continue;
      const d = disks.find((x) => x.id === id);
      if (!d || (d.stunUntilMs !== null && d.stunUntilMs > state.timeMs)) continue;
      if (sideDraw(state.rng, `${r.id}>${id}`, 'release') < biteChance(r, d, config)) disks = disks.map((x) => (x.id === id ? { ...x, stunUntilMs: state.timeMs + B.stumbleMs } : x));
    }
  }
  return { ...state, disks };
}
