import type { ResolvedConfig } from '../../config/game';
import { playDefOf } from '../playbook';
import type { ActivePath, PlayState } from '../state';

/**
 * The engine's own passer drops to fit the play (`next.qb.drop`, off by default): quick game, a short drop, set early; a
 * deep concept, a longer one. The book has one drop for every pass, so he stood at 7 yards on all of them and nearly
 * every sack lost exactly 7. Only a straight drop: a boot, a rollout or a play that holds him where he is keeps its own
 * path, and a person's passer keeps the drop he knows (he moves himself). No rolls.
 */
export function fitDrop(path: ActivePath | null, state: PlayState, config: ResolvedConfig): ActivePath | null {
  const Q = config.next.qb;
  if (!path || !Q.enabled || !Q.drop.enabled || config.qb.policy === 'player' || state.call.type !== 'pass') return path;
  if ((state.qb.slideId ?? config.qbSlides.defaultSlideId) !== 'drop' || !path.waypoints.length) return path;
  const def = state.playId === null ? null : playDefOf(config, state.playId);
  const more = Q.drop[(def?.type === 'pass' ? def.depth : undefined) ?? 'medium'];
  const last = path.waypoints.length - 1;
  return more === 0 ? path : { ...path, waypoints: path.waypoints.map((w, i) => (i === last ? { ...w, y: w.y - more } : w)) };
}
