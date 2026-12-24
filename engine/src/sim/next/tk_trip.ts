/**
 * Ankle tackles (`config.next.tk.trip`, off with `config.next.tk.enabled`; lane TK). The carrier has broken away and the
 * man behind him is losing the race: with nobody else in front to stop him, he leaves his feet for the ankles, once (he
 * is on the turf after it). A dive that gets there may take the carrier down, or only clip a heel and send him
 * stumbling (lane BC's `startStumble`), and then it is up to his balance and the stick.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { diskParams } from '../diskParams';
import type { PlayState, Stone } from '../state';
import { startStumble, stumbleOf } from './bc_stumble';

/** Does he leave his feet now? `beyond`: how far past his arms' reach the carrier is, yd. */
export function divesAtHeels(state: PlayState, tackler: Stone, carrier: Stone, beyond: number, diveReach: number, config: ResolvedConfig): boolean {
  const T = config.next.tk.trip;
  if (beyond <= 0 || beyond > diveReach) return false;
  const dx = carrier.pos.x - tackler.pos.x, dy = carrier.pos.y - tackler.pos.y, gap = det.hypot(dx, dy);
  const speed = det.hypot(carrier.vel.x, carrier.vel.y);
  if (gap === 0 || speed < T.carrierYps) return false;
  const ux = carrier.vel.x / speed, uy = carrier.vel.y / speed;
  // Straight behind him, not on an angle that may still get there…
  if ((dx * ux + dy * uy) / gap < T.fromBehindCos) return false;
  // …his own best is slower (at full tilt already, not still getting going)…
  if (speed - (tackler.vel.x * ux + tackler.vel.y * uy) < T.slowerYps || diskParams(config, tackler).maxSpeed * config.defense.speedMultiplier > speed) return false;
  // …and nobody else is in front to make the play.
  return !state.disks.some((d) => {
    if (d.side !== 'defense' || d.id === tackler.id || d.dormant || (d.stunUntilMs !== null && d.stunUntilMs > state.timeMs) || (d.block && d.block.untilMs > state.timeMs)) return false;
    const ox = d.pos.x - carrier.pos.x, oy = d.pos.y - carrier.pos.y;
    return ox * ux + oy * uy > 0 && det.hypot(ox, oy) <= T.helpYds;
  });
}

/** Chance a dive that got there only trips him: likelier the longer the reach. `stretch`: 0 at his arms' reach, 1 at full length. */
export const tripChance = (stretch: number, config: ResolvedConfig): number => {
  const T = config.next.tk.trip;
  return T.chance + T.perStretch * Math.max(0, Math.min(1, stretch));
};

/** A dive got to him: `tripped`, he stumbles on (`state`); else he is to go down (`state` has only the roll spent). */
export function trips(state: PlayState, carrier: Stone, tackler: Stone, stretch: number, config: ResolvedConfig): { state: PlayState; tripped: boolean } {
  const T = config.next.tk.trip;
  const roll = nextFloat(state.rng);
  const s: PlayState = { ...state, rng: roll.state };
  // Already stumbling: any hand on him finishes it.
  if (roll.value >= tripChance(stretch, config) || stumbleOf(state, carrier.id)) return { state: s, tripped: false };
  const on = startStumble(s, tackler.id, T.severity, config);
  if (!stumbleOf(on, carrier.id)) return { state: s, tripped: false };
  const until = state.timeMs + config.yac.tackle.missStunMs * config.yac.tackleStyle.dive.missStunFactor;
  return {
    state: {
      ...on,
      disks: on.disks.map((d) => (d.id === tackler.id ? { ...d, stunUntilMs: until } : d)),
      events: [...on.events, { type: 'dive', defenderId: tackler.id, carrierId: carrier.id, timeMs: state.timeMs, made: false }],
    },
    tripped: true,
  };
}
