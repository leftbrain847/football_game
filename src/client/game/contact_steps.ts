/**
 * Lane AN: how fast a body in a live contact may be drawn moving, so nobody slides. A tackler's lunge is spread over all
 * the time until his hands land; a man who missed or was knocked down gets up where he lies, and runs back to the sim's
 * place for him no faster than a man can. Only with `ContactPickConfig.next.enabled`. Presentation only, pure.
 */
import type { StepsConfig } from '../../game/contact_next_config';
import type { Root2 } from './players';

type Spot = { x: number; z: number };

const turn = (a: number, b: number, k: number): number => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
};

/** `from` a step of at most `stepM` (m) on toward `to`. */
export function stepTo(from: Spot, to: Spot, stepM: number): Spot {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  return d <= stepM || d === 0 ? { x: to.x, z: to.z } : { x: from.x + (dx / d) * stepM, z: from.z + (dz / d) * stepM };
}

/**
 * A tackler on his way in, `leftS` before his hands land: at `landMps`, or faster to be there on time, up to `landMaxMps`.
 * Still short of his place when they land, he closes the rest as he falls.
 */
export function lungeIn(at: Root2, place: Root2, leftS: number, dtS: number, c: StepsConfig): Root2 {
  const need = leftS > dtS ? Math.hypot(place.x - at.x, place.z - at.z) / leftS : 0;
  return { ...stepTo(at, place, Math.min(c.landMaxMps, Math.max(c.landMps, need)) * dtS), heading: place.heading };
}

/** Getting up, `inS` in: his root goes under his hips as the get-up fades in (3d_engine fades evenly over `fadeS`), so his body stays where it lies. */
export function rootUnder(lay: Root2, rest: Root2, inS: number, fadeS: number): Root2 {
  const k = fadeS > 0 ? Math.min(1, inS / fadeS) : 1;
  return { x: lay.x + (rest.x - lay.x) * k, z: lay.z + (rest.z - lay.z) * k, heading: rest.heading };
}

/** Back to where the sim has him: a little faster than he moves there (`simMps`), never past `topMps`. Null once he is there. */
export function runBack(at: Root2, sim: Root2, simMps: number, dtS: number, c: StepsConfig): Root2 | null {
  const step = Math.min(c.topMps, Math.max(c.minMps, simMps + c.gainMps)) * dtS;
  if (Math.hypot(sim.x - at.x, sim.z - at.z) <= step) return null;
  return { ...stepTo(at, sim, step), heading: turn(at.heading, sim.heading, Math.min(1, dtS / c.turnS)) };
}
