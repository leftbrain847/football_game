/**
 * Pace on the game screen (J, 2026-12-05): two choices in Settings (`DEFAULT_PACE_CHOICE`): the two-speed stick on by
 * default (J, 2026-12-06), auto patience off. Both off, your carrier always runs at his full speed and nothing new is sent.
 *
 * - **Two-speed stick** (`stick`): the dial gets an inner ring (`innerShare` of its radius). Thumb inside it (past the
 *   dead zone) he jogs at `jogShare` of his speed, to let blocks set up; past it he sprints. The screen sends the
 *   engine's `pace` input when the zone changes (logged and replayed like every input), buzzes once per crossing
 *   (`vibrateMs`, where the device can) and brightens the knob in the sprint zone.
 * - **Auto patience** (`auto`): the engine's `moves.pace.auto` turned on for your carrier: he waits behind an engaged
 *   blocker by himself while the lane ahead is shut.
 *
 * With both, the slower applies (the engine takes the lower). The engine's carriers always run at full speed. Pure.
 */
import type { DeepPartial, GameConfig } from '../../engine/src';

export interface PaceChoice {
  /** The two-speed stick. */
  stick: boolean;
  /** Auto patience. */
  auto: boolean;
}

/** Off by default for now: J tests, then likely makes one of them default here. */
export const DEFAULT_PACE_CHOICE: PaceChoice = { stick: true, auto: false };

export interface StickPaceConfig {
  /**
   * The inner ring's radius, as a share of the dial's radius (where the knob is drawn out to). One value for the drawn ring
   * and the jog/sprint line (J, 2026-12-05: "the inner circle feels a little too small": 0.55 → 0.7, about 31 px at the
   * 44 px dial, clearly wider than the 16 px knob, with the sprint zone still out past it).
   */
  innerShare: number;
  /** Inside the inner ring: this share of his speed. */
  jogShare: number;
  /** One short buzz per crossing of the inner ring, in ms (`navigator.vibrate`, where there is one). */
  vibrateMs: number;
}

export const DEFAULT_STICK_PACE: StickPaceConfig = { innerShare: 0.7, jogShare: 0.6, vibrateMs: 12 };

/** Where the steering thumb is: off the dial or in the dead zone (`free`: he runs as ever), the inner ring, or past it. */
export type PaceZone = 'free' | 'jog' | 'sprint';

/**
 * The zone for a thumb `distPx` from the dial's centre. The dead zone is `free` (he runs straight upfield, as ever);
 * on the inner ring itself he jogs; past it he sprints.
 */
export function paceZone(distPx: number | null, dial: { radiusPx: number; deadZonePx: number }, c: StickPaceConfig = DEFAULT_STICK_PACE): PaceZone {
  if (distPx === null || distPx <= dial.deadZonePx) return 'free';
  return distPx <= dial.radiusPx * c.innerShare ? 'jog' : 'sprint';
}

/** The share of his speed a zone asks for. */
export const zoneShare = (z: PaceZone, c: StickPaceConfig = DEFAULT_STICK_PACE): number => (z === 'jog' ? c.jogShare : 1);

/** A crossing of the inner ring (jog ↔ sprint): the moment to buzz. Lifting or landing in the dead zone isn't one. */
export const crossedRing = (from: PaceZone, to: PaceZone): boolean => from !== to && from !== 'free' && to !== 'free';

/**
 * The stick's pace as the thumb moves: the new zone, the `pace` input to send (only when the share changes from
 * `sent`), and one buzz per crossing through `vibrate`.
 */
export function paceStep(prev: PaceZone, next: PaceZone, sent: number, vibrate: ((ms: number) => unknown) | null, c: StickPaceConfig = DEFAULT_STICK_PACE): { zone: PaceZone; send: number | null } {
  if (crossedRing(prev, next)) vibrate?.(c.vibrateMs);
  const share = zoneShare(next, c);
  return { zone: next, send: share !== sent ? share : null };
}

/** The engine layer for auto patience (only `screen.ts` hands it over, and only for your own carrier's snaps). */
export const autoPaceLayer = (on: boolean): DeepPartial<GameConfig> => (on ? { moves: { pace: { auto: { enabled: true } } } } : {});
