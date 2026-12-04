/**
 * Ball-flight physics (`config/flight.ts`): factors on the engine's calibrated flight. With no `qb.flight`, or every
 * dial at its standard, each factor is exactly 1 (and the range has no cap), so flights are bit-for-bit today's.
 */
import { FLIGHT_STANDARD, type FlightConfig } from '../config/flight';
import type { ResolvedConfig } from '../config/game';
import * as det from '../math/det';

const S = FLIGHT_STANDARD;
/** A flight config with any missing dial at its standard (a rules layer may set only one). */
const norm = (f: Partial<FlightConfig> | undefined): FlightConfig | undefined =>
  f ? { gravityYdsPerS2: f.gravityYdsPerS2 ?? S.gravity, air: f.air ?? S.air, spiral: f.spiral ?? S.spiral } : undefined;
const gravityOf = (f: FlightConfig): number => Math.max(S.minGravity, f.gravityYdsPerS2);

/** Time aloft for a throw of `distYds`, against the calibrated flight (1 at the standard). */
export function flightTimeFactor(distYds: number, raw: Partial<FlightConfig> | undefined): number {
  const f = norm(raw);
  if (!f) return 1;
  const g = f.gravityYdsPerS2 === S.gravity ? 1 : det.pow(S.gravity / gravityOf(f), 0.5);
  const k = S.dragPerYd * (Math.max(0, f.air) - S.air);
  const kd = k * Math.max(0, distYds);
  const drag = k === 0 || kd === 0 ? 1 : (det.exp(kd) - 1) / kd;
  return g * drag;
}

/** The longest a passer with arm factor `arm` can throw (Infinity at the standard gravity: the calibrated arm). */
export function rangeYds(arm: number, raw: Partial<FlightConfig> | undefined): number {
  const f = norm(raw);
  if (!f || f.gravityYdsPerS2 === S.gravity) return Infinity;
  return S.rangeYds * arm * (S.gravity / gravityOf(f));
}

/** Scatter against a normal spiral (1 at the standard). */
export function spiralScatter(raw: Partial<FlightConfig> | undefined): number {
  const f = norm(raw);
  if (!f || f.spiral === S.spiral) return 1;
  return Math.max(S.minScatter, 1 + S.spiralScatter * (1 / Math.max(S.minSpiral, f.spiral) - 1));
}

/** How much the wind can push a ball against the standard: thinner air and a tight spiral, less (1 at the standard). */
export function windShare(raw: Partial<FlightConfig> | undefined): number {
  const f = norm(raw);
  if (!f || (f.air === S.air && f.spiral === S.spiral)) return 1;
  return Math.max(0, f.air) * det.pow(1 / Math.max(S.minSpiral, f.spiral), S.spiralWind);
}

export const flightOf = (config: ResolvedConfig): FlightConfig | undefined => config.qb.flight;
