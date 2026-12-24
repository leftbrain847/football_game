/**
 * Ankle tackles (`config.next.tk.trip`, off with `config.next.tk.enabled`; lane TK). A man losing a foot race doesn't
 * trail along just out of reach: he leaves his feet for the ankles, once (he is on the turf after it). A dive that gets
 * there may take the carrier down, or only clip a heel and send him stumbling (lane BC's `startStumble`), and then it is
 * up to his balance and the stick.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import type { PlayState, Stone } from '../state';
import { startStumble, stumbleOf } from './bc_stumble';

/** Does he leave his feet now? `beyond`: how far past his arms' reach the carrier is, yd. */
export function divesAtHeels(tackler: Stone, carrier: Stone, beyond: number, diveReach: number, config: ResolvedConfig): boolean {
  const T = config.next.tk.trip;
  if (beyond <= 0 || beyond > diveReach) return false;
  const dx = carrier.pos.x - tackler.pos.x, dy = carrier.pos.y - tackler.pos.y, gap = det.hypot(dx, dy);
  const speed = det.hypot(carrier.vel.x, carrier.vel.y);
  if (gap === 0 || speed < T.carrierYps) return false;
  // From beside him or behind (the way from the tackler to him is the way he runs)…
  if ((dx * carrier.vel.x + dy * carrier.vel.y) / (gap * speed) < T.fromBehindCos) return false;
  // …and not catching him.
  return ((tackler.vel.x - carrier.vel.x) * dx + (tackler.vel.y - carrier.vel.y) * dy) / gap < T.closingYps;
}

/** Chance a dive that got there only trips him: likelier the longer the reach. `stretch`: 0 at his arms' reach, 1 at full length. */
export const tripChance = (stretch: number, config: ResolvedConfig): number => {
  const T = config.next.tk.trip;
  return T.chance + T.perStretch * Math.max(0, Math.min(1, stretch));
};

/** A dive got to him: clipped, he stumbles on (the new state), or he's down (`null`; the roll is in `rng`). */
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
