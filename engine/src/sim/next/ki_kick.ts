/**
 * A kick struck by hand (`next.ki`): how the press (`KickPress`) moves the engine's own odds. The rolls are the engine's
 * (`series/specialTeams.ts`), in the same order from the same seed: an even press gives exactly today's kick, a better one
 * better odds, a worse one worse. Off, or with no press, every function hands back what it was given.
 */
import type { KickPress } from '../../config/next/ki';
import type { ResolvedConfig } from '../../config/game';
import { FLIGHT_STANDARD } from '../../config/flight';
import * as det from '../../math/det';
import { windShare } from '../flight';

export type { KickPress, KickMeterConfig, NextKiConfig } from '../../config/next/ki';

/** The press in force on this kick, its numbers in range, or null (the engine kicks). */
export function pressOf(config: ResolvedConfig): KickPress | null {
  const k = config.next?.ki;
  if (!k?.enabled || !k.press) return null;
  const { power, aim } = k.press;
  return { power: Number.isFinite(power) ? Math.max(0, Math.min(2, power)) : 0, aim: Number.isFinite(aim) ? Math.max(-1, Math.min(1, aim)) : 0 };
}

/** How long a ball that peaks `apexYds` up is in the air, in seconds. */
export function hangSeconds(apexYds: number, config: ResolvedConfig): number {
  const g = Math.max(FLIGHT_STANDARD.minGravity, config.qb.flight?.gravityYdsPerS2 ?? FLIGHT_STANDARD.gravity);
  return 2 * det.pow((2 * Math.max(0, apexYds)) / g, 0.5);
}

/** How far the wind takes a ball that is up `seconds` across the field, in yards (to the kicking team's right, positive). */
export function kickDrift(seconds: number, config: ResolvedConfig): number {
  const w = config.qb.wind;
  if (!w || !(w.speedYdsPerS > 0)) return 0;
  return w.speedYdsPerS * det.sin((w.towardDeg * Math.PI) / 180) * windShare(config.qb.flight) * config.next.ki.meter.driftShare * seconds;
}

/** Seconds a place kick of `distanceYds` takes to the posts: near enough for the wind and the picture (a 50-yarder, about 2 s). */
export const placeKickSeconds = (distanceYds: number): number => 0.8 + Math.max(0, distanceYds) * 0.024;

/** How far off line the strike is at the posts, wind and all, in yards (right positive). */
export function offLine(press: KickPress, distanceYds: number, config: ResolvedConfig): number {
  return press.aim * config.next.ki.meter.place.aimYds + kickDrift(placeKickSeconds(distanceYds), config);
}

/** The chance a place kick is good, struck with this kick's press: `chance` (the engine's, for this distance and kicker) moved in log-odds. */
export function struckChance(chance: number, distanceYds: number, config: ResolvedConfig): number {
  const press = pressOf(config);
  if (!press || !(chance > 0) || !(chance < 1)) return chance;
  const shift = strikeShift(press, distanceYds, config);
  if (shift === 0) return chance;
  const odds = (chance / (1 - chance)) * det.exp(shift);
  return odds / (1 + odds);
}

/** What the strike does to the log-odds: + better than the even press, - worse, 0 at it. */
export function strikeShift(press: KickPress, distanceYds: number, config: ResolvedConfig): number {
  const M = config.next.ki.meter, P = M.place;
  const off = Math.abs(offLine(press, distanceYds, config));
  const line = off / M.evenAimYds, leg = (press.power - 1) / M.evenPower;
  const miss = (1 - P.powerShare) * line * line + P.powerShare * leg * leg;
  return Math.max(P.minShift, P.gain * (1 - miss) - P.edgeGain * Math.max(0, off - P.edgeYds));
}

/** A punt as struck: how far it goes, where across the field it comes down, and what is left of a return. */
export interface StruckPunt {
  grossYds: number;
  /** Where it comes down (or crosses the sideline), yards from the left one as the kicking team looks. */
  landX: number;
  /** It crossed a sideline: dead there, no return. */
  outOfBounds: boolean;
  /** What a return's length is multiplied by. */
  returnShare: number;
}

/**
 * This kick's press on a punt that would go `grossYds`, from `spotX` across the field. Leg: the even press is the
 * punter's own distance, a cleaner one a little more, a held-back or overkicked one less, yard for yard. Aim: at a
 * sideline, dead where it crosses, or hemmed in near it. Null: no press.
 */
export function struckPunt(grossYds: number, spotX: number, config: ResolvedConfig): StruckPunt | null {
  const press = pressOf(config);
  if (!press) return null;
  const M = config.next.ki.meter, P = M.punt, width = config.sport.field.widthYds;
  const gross = grossYds * Math.max(P.minShare, 1 + M.evenPower - Math.abs(press.power - 1));
  // Straight on (aim 0) comes down where it was kicked from; the aim leans it across, more the further it goes.
  const across = press.aim * P.aimYds * Math.min(1, gross / config.specialTeams.punt.grossYds) + kickDrift(hangSeconds(puntApex(gross), config), config);
  const x = spotX + across;
  const room = across > 0 ? width - spotX : spotX;
  if (across !== 0 && Math.abs(across) >= room) return { grossYds: gross * (room / Math.abs(across)), landX: across > 0 ? width : 0, outOfBounds: true, returnShare: 0 };
  const edge = Math.min(x, width - x);
  return { grossYds: gross, landX: x, outOfBounds: false, returnShare: press.aim !== 0 && edge < P.hemYds ? P.hemmedShare : 1 };
}

/** How high a punt of `grossYds` goes, in yards (45 yards: about 4.4 s up). */
export const puntApex = (grossYds: number): number => 6 + 0.45 * Math.max(0, grossYds);
