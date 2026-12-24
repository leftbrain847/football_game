import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { ratingFactor } from '../ratings';
import { playDefOf } from '../playbook';
import type { ActivePath, PlayState, Stone } from '../state';
import { engagementOf } from '../trenches';

/**
 * The engine's own passer moves in the pocket (`next.qb.feet`, off by default): he feels a man coming, goes where the
 * room is (a slide, a step up, a step back), and sets his feet again when it is over. He uses the same
 * steering a person does (`qb.move`), so a sack comes where he got to; he sets his feet to throw, and a throw let go before
 * they are set misses the way a person's does (sim/next/qb_body.ts). No rolls. A person's passer is never touched, and with a shaped pocket (`next.ol`) the step
 * up is that feature's (`climbPocket`): this one only slides, because that
 * feature sets his feet again after any step up or back.
 */

/**
 * The drop fits the play: quick game, a short one, set early; a deep concept, a longer one. The engine's own passer, at
 * the snap (a person's keeps the drop he knows and moves himself). Only a straight drop: a boot, a rollout or a play that holds him where he is keeps its own path.
 */
export function fitDrop(path: ActivePath | null, state: PlayState, config: ResolvedConfig): ActivePath | null {
  const Q = config.next.qb;
  if (!path || !Q.enabled || !Q.feet.enabled || config.qb.policy === 'player' || state.call.type !== 'pass' || !straightDrop(state, config) || !path.waypoints.length) return path;
  const def = state.playId === null ? null : playDefOf(config, state.playId);
  const more = Q.feet.drop[(def?.type === 'pass' ? def.depth : undefined) ?? 'medium'];
  const last = path.waypoints.length - 1;
  return more === 0 ? path : { ...path, waypoints: path.waypoints.map((w, i) => (i === last ? { ...w, y: w.y - more } : w)) };
}

/** A straight drop, not a boot, a rollout or a play that holds him where he is: only then are his feet his own. */
const straightDrop = (state: PlayState, config: ResolvedConfig): boolean => (state.qb.slideId ?? config.qbSlides.defaultSlideId) === 'drop';

interface Threat { x: number; y: number; vx: number; vy: number }

/** The men he feels now: free ones within `feelYds`, blocked ones only when they are nearly on him; both by his awareness. */
function threatsTo(state: PlayState, qb: Stone, config: ResolvedConfig): Threat[] {
  const F = config.next.qb.feet, line = state.line;
  if (!line || line.mode !== 'pass') return [];
  const feel = ratingFactor(qb, 'awareness', F.awareness, config.ratings);
  const out: Threat[] = [];
  for (const id of line.rushers) {
    const r = state.disks.find((d) => d.id === id);
    if (!r) continue;
    const near = det.hypot(r.pos.x - qb.pos.x, r.pos.y - qb.pos.y);
    // A man running away from him is no threat, however near (by the man's own run: a passer who outpaces him still feels him).
    const closing = near > 0 ? ((qb.pos.x - r.pos.x) * r.vel.x + (qb.pos.y - r.pos.y) * r.vel.y) / near : 0;
    if (closing > -F.easingYdsPerS && near <= (engagementOf(line, id) ? F.blockedYds : F.feelYds) * feel) out.push({ x: r.pos.x, y: r.pos.y, vx: r.vel.x, vy: r.vel.y });
  }
  return out;
}

/** How much room he would have in `leadS` if he goes (dx, dy) at `speed`: the nearest man then. */
function roomAfter(qb: Stone, dx: number, dy: number, speed: number, threats: readonly Threat[], leadS: number): number {
  const x = qb.pos.x + dx * speed * leadS, y = qb.pos.y + dy * speed * leadS;
  let room = Number.POSITIVE_INFINITY;
  for (const t of threats) {
    // He comes on as fast as he is closing on that spot now.
    const d = det.hypot(t.x - x, t.y - y);
    const closing = d > 0 ? ((x - t.x) * t.vx + (y - t.y) * t.vy) / d : 0;
    room = Math.min(room, d - Math.max(0, closing) * leadS);
  }
  return room;
}

/** One tick of his feet, before he decides what to do with the ball. */
export function pocketFeet(state: PlayState, qb: Stone, config: ResolvedConfig): PlayState {
  const Q = config.next.qb, F = Q.feet;
  if (!Q.enabled || !F.enabled || config.qb.policy === 'player' || state.call.type !== 'pass' || !straightDrop(state, config)) return state;
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  if (elapsed < F.afterMs) return state;
  const now = state.qb.move;
  // The shaped pocket is taking him up: leave him to it.
  if (config.next.ol.enabled && now && now.y > 0) return state;
  const go = (x: number, y: number): PlayState => ((now?.x ?? 0) === x && (now?.y ?? 0) === y ? state : { ...state, qb: { ...state.qb, move: { x, y } } });
  const settle = (): PlayState => (now && (now.x !== 0 || now.y !== 0) ? go(0, 0) : state);
  if (state.qb.windup) return settle();
  // He reads it every `thinkMs`, not every tick.
  if (elapsed % F.thinkMs >= config.sim.tickMs) return state;
  const threats = threatsTo(state, qb, config);
  if (!threats.length) return settle();
  const speed = config.qb.pocket.speedShare * F.speedYdsPerS;
  const stay = roomAfter(qb, 0, 0, speed, threats, F.leadS);
  if (stay >= F.roomYds) return settle();
  const options: [number, number][] = config.next.ol.enabled ? [[-1, 0], [1, 0]] : [[-1, 0], [1, 0], [0, 1], [-0.7, 0.7], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7]];
  let best: [number, number] | null = null, most = stay + F.gainYds;
  for (const [x, y] of options) {
    const at = qb.pos.x + x * speed * F.leadS;
    if (Math.abs(at - state.spotX) > F.boxYds || at < 1 || at > config.sport.field.widthYds - 1) continue;
    const depth = state.losY - qb.pos.y;
    if ((y > 0 && depth < F.upToYds) || (y < 0 && depth > F.backToYds)) continue;
    // Keep going the way he is going unless the other way is clearly better.
    const room = roomAfter(qb, x, y, speed, threats, F.leadS) + (now && now.x === x && now.y === y ? F.gainYds : 0);
    if (room > most) { most = room; best = [x, y]; }
  }
  return best ? go(best[0], best[1]) : settle();
}
