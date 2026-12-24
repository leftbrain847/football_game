/**
 * The kick meter (lane KI): hold to swing, slide to aim, let go to kick. One thumb: down anywhere starts the leg, which
 * fills as you hold; the thumb's slide points the kick; the line sways, less for a surer kicker; letting go in the band
 * strikes it clean. Gives the engine a `KickPress` (`next.ki`). Pure: times come in, nothing is read from a clock.
 */
import type { KickPress, ResolvedConfig } from '../../../engine/src';

export interface MeterConfig {
  /** Holding fills the leg from nothing to a full swing (1) in this long, ms, and on to `maxPower` at the same rate. */
  fillMs: number;
  maxPower: number;
  /** A touch shorter than this is a tap, not a kick, ms. */
  minHoldMs: number;
  /** The thumb slides this far, px, for one yard at the posts (a punt: one yard where it lands). */
  pxPerYd: { place: number; punt: number };
  /** The line sways this far each way, yards at the posts, for a neutral kicker, once in `swayMs`; a 100 accuracy takes `swayPerAccuracy` of it off. */
  swayYds: number;
  swayMs: number;
  swayPerAccuracy: number;
  /** Arrow keys: yards a second. */
  keyYdsPerS: number;
}

export const DEFAULT_METER: MeterConfig = {
  fillMs: 1050, maxPower: 1.3, minHoldMs: 120, pxPerYd: { place: 16, punt: 6 }, swayYds: 1.5, swayMs: 1900, swayPerAccuracy: 0.5, keyYdsPerS: 6,
};

export interface MeterState {
  kind: 'place' | 'punt';
  /** When the thumb went down, and where; null: nothing held yet. */
  down: { at: number; x: number } | null;
  /** How far the aim has been moved, in yards (kept between touches), and at the thumb's touch. */
  aimYds: number;
  aimAtDown: number;
  /** The kick, once let go. */
  press: KickPress | null;
}

export const newMeter = (kind: MeterState['kind']): MeterState => ({ kind, down: null, aimYds: 0, aimAtDown: 0, press: null });

/** How far the aim can go, in yards: the engine's `aim` 1. */
export const aimReach = (kind: MeterState['kind'], cfg: ResolvedConfig): number => (kind === 'punt' ? cfg.next.ki.meter.punt.aimYds : cfg.next.ki.meter.place.aimYds);

export function meterDown(m: MeterState, at: number, x: number): MeterState {
  return m.press || m.down ? m : { ...m, down: { at, x }, aimAtDown: m.aimYds };
}

export function meterMove(m: MeterState, x: number, cfg: ResolvedConfig, c: MeterConfig = DEFAULT_METER): MeterState {
  if (!m.down || m.press) return m;
  const reach = aimReach(m.kind, cfg), yds = m.aimAtDown + (x - m.down.x) / c.pxPerYd[m.kind];
  return { ...m, aimYds: Math.max(-reach, Math.min(reach, yds)) };
}

/** The aim moved by hand (arrow keys), in yards. */
export function meterNudge(m: MeterState, yds: number, cfg: ResolvedConfig): MeterState {
  if (m.press) return m;
  const reach = aimReach(m.kind, cfg), next = Math.max(-reach, Math.min(reach, m.aimYds + yds));
  return { ...m, aimYds: next, aimAtDown: m.aimAtDown + (next - m.aimYds) };
}

/** The leg now: 0 until the thumb is down. */
export const powerAt = (m: MeterState, now: number, c: MeterConfig = DEFAULT_METER): number => (m.press ? m.press.power : m.down ? Math.min(c.maxPower, Math.max(0, now - m.down.at) / c.fillMs) : 0);

/** The sway now, in yards: a slow swing either side of the aim, from the middle as the thumb goes down. `accuracy` is the kicker's rating delta (-1 to 1). */
export function swayAt(m: MeterState, now: number, accuracy: number, c: MeterConfig = DEFAULT_METER): number {
  if (!m.down || m.kind === 'punt') return 0;
  return c.swayYds * (1 - c.swayPerAccuracy * accuracy) * Math.sin((2 * Math.PI * (now - m.down.at)) / c.swayMs);
}

/** Let go: the kick, or (a tap) back to waiting. */
export function meterUp(m: MeterState, now: number, accuracy: number, cfg: ResolvedConfig, c: MeterConfig = DEFAULT_METER): MeterState {
  if (!m.down || m.press) return m;
  if (now - m.down.at < c.minHoldMs) return { ...m, down: null };
  const aim = Math.max(-1, Math.min(1, (m.aimYds + swayAt(m, now, accuracy, c)) / aimReach(m.kind, cfg)));
  return { ...m, press: { power: powerAt(m, now, c), aim } };
}

/** The strike in a word, for the picture after it. */
export function strikeWord(p: KickPress, cfg: ResolvedConfig): string {
  const even = cfg.next.ki.meter.evenPower, d = p.power - 1;
  return Math.abs(d) <= even * 0.6 ? 'Pure strike' : Math.abs(d) <= even * 1.4 ? 'Solid' : d < 0 ? 'Held back' : 'Overkicked';
}
