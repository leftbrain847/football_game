/**
 * Next gameplay, lane BC: the reach (`config.next.bc.reach`) and getting skinny (`.skinny`).
 *
 * - **Reach.** Close to the goal line or the line to gain, a hurdle press (or a truck press with nobody square in front)
 *   is a dive with the ball out at arm's length. The ball counts, not his feet: over the plane is a touchdown, even with
 *   his body on its way out at the pylon. He can't change his mind, he is down where he lands, and a hand on him on the
 *   way is far likelier to knock it loose.
 * - **Skinny.** Covering the ball (`protect`) turns his shoulders: he takes up a little less room between bodies. It costs
 *   the speed covering up always costs, so it is for the tight spots.
 */
import type { ResolvedConfig } from '../../config/game';
import type { MoveKind } from '../../config/moves';
import * as det from '../../math/det';
import { distance } from '../../math/vec';
import { sizeOf } from '../collide';
import { goalLineY } from '../field';
import { inchesOver } from '../height';
import { activeMove, headingOf, threatOf } from '../moves';
import { diskOf, type PlayState, type Stone } from '../state';
import { carrierDown, tackled, tackleReach } from '../yac';
import { mix } from './bc_stumble';

/** A dive under way (`PlayState.reach`; absent unless he dives). */
export interface ReachState {
  carrierId: string;
  line: 'goal' | 'sticks';
  startMs: number;
  untilMs: number;
  /** His body crossed the sideline in the air: he lands out (the field's edge holds him in, so it is noted as it happens). */
  wide?: true;
}

/** The dive this player is in now, if any. */
export const reachOf = (state: Pick<PlayState, 'reach' | 'yac'>, id: string): ReachState | null => (state.reach && state.reach.carrierId === id && state.yac?.carrierId === id ? state.reach : null);

/** How far ahead of his body the ball is (yd): his arms in a dive, longer on a taller man; 0 for anyone else. */
export function reachArm(state: PlayState, id: string, config: ResolvedConfig): number {
  const c = reachOf(state, id) ? diskOf(state.disks, id) : undefined, R = config.next.bc.reach;
  return c ? Math.max(0, R.armYds + R.armPerInch * inchesOver(c, config)) : 0;
}

/** Hook for the fumble factor (`own`: the move's and the stumble's): the ball is out at arm's length, whatever he covered a moment ago. */
export const reachFumble = (state: PlayState, id: string, own: number, config: ResolvedConfig): number => (reachOf(state, id) ? Math.max(1, own) * config.next.bc.reach.fumbleFactor : own);

/** The line he could reach for now: the goal line first, then the line to gain; `null` when neither is `rangeYds` away. */
export function lineInReach(state: PlayState, config: ResolvedConfig): 'goal' | 'sticks' | null {
  const N = config.next.bc, c = state.yac ? diskOf(state.disks, state.yac.carrierId) : undefined;
  if (!N.enabled || state.phase !== 'live' || !c || c.side !== 'offense' || reachOf(state, c.id) || activeMove(state)?.kind === 'slide') return null;
  const near = (y: number): boolean => y > c.pos.y && y - c.pos.y <= N.reach.rangeYds;
  if (near(goalLineY(config.sport))) return 'goal';
  return N.reach.sticks && near(state.losY + state.situation.distance) ? 'sticks' : null;
}

/** Hook for `canMove` and `startMove`: whether this press is a reach (a truck only with nobody square in front to run over). */
export function reachReady(state: PlayState, kind: MoveKind | undefined, config: ResolvedConfig): boolean {
  if ((kind !== 'hurdle' && kind !== 'truck') || lineInReach(state, config) === null) return false;
  // For the goal line, or on a down the drive hangs on, a hurdle is the dive. Else a man square in front is there to be hurdled.
  if (kind === 'hurdle' && (lineInReach(state, config) === 'goal' || state.situation.down >= config.next.bc.reach.sticksDown)) return true;
  const t = threatOf(state, config);
  return !t || t.headOn < config.next.bc.reach.truckHeadOn || t.contactMs > config.next.bc.reach.truckMs;
}

/** He dives. */
export function startReach(state: PlayState, config: ResolvedConfig): PlayState {
  const line = lineInReach(state, config), R = config.next.bc.reach;
  const c = line ? diskOf(state.disks, state.yac!.carrierId)! : null;
  if (!line || !c) return state;
  // Out along his run, but always for the line.
  const h = headingOf(c), y = Math.max(h.y, R.minUpfield), l = det.hypot(h.x, y);
  const v = Math.max(det.hypot(c.vel.x, c.vel.y), R.lungeYps);
  const { stumble: _feet, ...rest } = state;
  void _feet;
  return {
    ...rest,
    // Whatever he was doing on his feet (a juke's hop) is over.
    ...(state.moves ? { moves: { ...state.moves, active: null } } : {}),
    disks: state.disks.map((d) => (d.id === c.id ? { ...d, vel: { x: (h.x / l) * v, y: (y / l) * v } } : d)),
    reach: { carrierId: c.id, line, startMs: state.timeMs, untilMs: state.timeMs + R.diveMs },
    events: [...state.events, { type: 'reach', carrierId: c.id, line, timeMs: state.timeMs }],
  };
}

/**
 * End of a tick: a dive that has run its course. A free tackler in reach as he lands has him (the tackle's own fumble
 * roll, the ball still out); with nobody there he is down where the ball came down.
 */
export function reachTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (state.phase !== 'live') return state;
  const id = state.yac?.carrierId;
  const r = id ? reachOf(state, id) : null;
  // He got rid of it on the way (a lateral): the dive is over, for him and for the man who has it.
  if (!id || !r) {
    const { reach: _over, ...rest } = state;
    void _over;
    return rest;
  }
  const c = diskOf(state.disks, id)!;
  const body = sizeOf(config, c), width = config.sport.field.widthYds;
  const wide = r.wide || (config.yac.sidelineEndsPlay && (c.pos.x <= body + 1e-6 || c.pos.x >= width - body - 1e-6));
  if (state.timeMs < r.untilMs) return wide && !r.wide ? { ...state, reach: { ...r, wide: true } } : state;
  let by: Stone | null = null, near = Number.POSITIVE_INFINITY;
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.dormant || d.block || (d.stunUntilMs !== null && d.stunUntilMs > state.timeMs)) continue;
    const gap = distance(d.pos, c.pos);
    if (gap <= tackleReach(config, c, d) && gap < near) {
      by = d;
      near = gap;
    }
  }
  if (by) return tackled(state, c, by, config);
  return carrierDown(state, c, wide ? 'outOfBounds' : 'whistle', config, c.pos.y + reachArm(state, id, config));
}

/** Whether an engine-run carrier dives now: close enough for his arms, and a tackler about to end it. */
export function aiReach(state: PlayState, config: ResolvedConfig): boolean {
  const R = config.next.bc.reach, line = lineInReach(state, config);
  // For the sticks it costs him the rest of the run: only when the drive hangs on it.
  if (!line || config.yac.carrier.control !== 'auto' || (line === 'sticks' && state.situation.down < config.next.bc.reach.sticksDown)) return false;
  const c = diskOf(state.disks, state.yac!.carrierId)!;
  const to = (line === 'goal' ? goalLineY(config.sport) : state.losY + state.situation.distance) - c.pos.y;
  if (to > R.aiYds) return false;
  const t = threatOf(state, config);
  return !!t && t.contactMs <= R.aiMs && mix(state, c.id, 21) < R.aiChance;
}

/** Skinny now: covering the ball with it on. */
const skinny = (state: PlayState, id: string, config: ResolvedConfig): boolean => config.next.bc.enabled && state.yac?.carrierId === id && activeMove(state)?.kind === 'protect';

/** Hook for `separate`: his body's size as a share of itself. */
export const skinnyBody = (state: PlayState, id: string, config: ResolvedConfig): number => (skinny(state, id, config) ? config.next.bc.skinny.bodyShare : 1);
