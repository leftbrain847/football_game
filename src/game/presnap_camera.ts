/**
 * The camera before the snap (J, 2026-12-21; docs/decisions/presnap_camera.md): on your ball, the run stick (the left
 * thumb) turns the camera. A turn made before the snap holds for a set time counted from the snap, then eases back to
 * center (the picked view's own saved turn). The time shows on a small dial the player scrolls up or down, for that snap
 * only. Presentation only: nothing here reaches the simulation, the play log or a replay.
 *
 * Pure: no DOM, no clock. Screen px are CSS px, y down; turns are degrees, clockwise on the screen positive.
 */
import type { Vec } from '../../engine/src';

export interface PresnapCameraConfig {
  /** How long a turn holds after the snap, seconds: the default, and what the dial scrolls between, by `stepS`. */
  holdS: number;
  minHoldS: number;
  maxHoldS: number;
  stepS: number;
  /** The way back to center takes this long, seconds (smooth at both ends). */
  easeS: number;
  /** The camera's turn with the stick held fully to one side, degrees a second (to the right: clockwise). */
  turnDegPerS: number;
  /** The seconds dial: its radius, its gap from the run stick, and the thumb travel for one step, px. */
  dialR: number;
  gapPx: number;
  pxPerStep: number;
  words: { unit: string; lock: string };
}

/**
 * The dial's last stop, past `maxHoldS`: a lock (J, 2026-12-31: "the dial should end in a lock icon that simply locks it
 * for the full play"). Held for ever, so nothing eases back before the next snap.
 */
export const HOLD_LOCK = Infinity;

export const DEFAULT_PRESNAP_CAMERA: PresnapCameraConfig = {
  holdS: 3,
  minHoldS: 0,
  maxHoldS: 10,
  stepS: 1,
  easeS: 0.6,
  turnDegPerS: 60,
  dialR: 28,
  gapPx: 30,
  pxPerStep: 22,
  words: { unit: 'sec', lock: 'play' },
};

/** How far to the side the stick is, -1..1: nothing inside the dead zone, full at the dial's radius. Up and down turn nothing. */
export function stickTurn(dx: number, radiusPx: number, deadPx: number): number {
  const past = Math.abs(dx) - deadPx;
  if (past <= 0 || radiusPx <= deadPx) return 0;
  return Math.sign(dx) * Math.min(1, past / (radiusPx - deadPx));
}

/** The hold after scrolling `upPx` from `fromS` (up: longer; down: shorter), in whole steps, within the limits; one step past the longest is the lock. */
export function scrollHold(fromS: number, upPx: number, c: PresnapCameraConfig = DEFAULT_PRESNAP_CAMERA): number {
  const lock = c.maxHoldS + c.stepS;
  const s = Math.min(fromS, lock) + Math.trunc(upPx / c.pxPerStep) * c.stepS;
  return s >= lock ? HOLD_LOCK : Math.max(c.minHoldS, s);
}

/** A turn being held since the snap: how far from center it was then, for how long it holds, and the time gone. */
export interface CameraHold {
  offsetDeg: number;
  holdS: number;
  elapsedS: number;
}

/** The hold to run from the snap, or null when the camera sits at center. */
export function startHold(offsetDeg: number, holdS: number): CameraHold | null {
  return offsetDeg === 0 ? null : { offsetDeg, holdS, elapsedS: 0 };
}

/** `dtS` later: how far from center the camera is now, and the hold still running (null once back at center). */
export function holdStep(h: CameraHold, dtS: number, c: PresnapCameraConfig = DEFAULT_PRESNAP_CAMERA): { hold: CameraHold | null; offsetDeg: number } {
  const elapsedS = h.elapsedS + dtS;
  const p = Math.min(1, Math.max(0, (elapsedS - h.holdS) / c.easeS));
  if (p >= 1) return { hold: null, offsetDeg: 0 };
  return { hold: { ...h, elapsedS }, offsetDeg: h.offsetDeg * (1 - p * p * (3 - 2 * p)) };
}

/**
 * Where the seconds dial sits: over the run stick, else under it, else beside it (toward the middle first): the first
 * spot that is on the `screen`, under `safeTop` and clear of the `others` (the d-pad, the camera dial).
 */
export function holdDialCentre(
  stick: Vec, stickR: number, safeTop: number, c: PresnapCameraConfig = DEFAULT_PRESNAP_CAMERA,
  around: { screen?: { w: number; h: number }; others?: readonly { at: Vec; r: number }[] } = {},
): Vec {
  const off = stickR + c.gapPx + c.dialR, { w, h } = around.screen ?? { w: Infinity, h: Infinity };
  const up = { x: stick.x, y: stick.y - off }, down = { x: stick.x, y: stick.y + off };
  const inward = stick.x < w / 2 ? 1 : -1;
  const spots = [up, down, { x: stick.x + inward * off, y: stick.y }, { x: stick.x - inward * off, y: stick.y }];
  const fits = (p: Vec) => p.x >= c.dialR && p.x <= w - c.dialR && p.y - c.dialR >= safeTop && p.y + c.dialR <= h;
  const clear = (p: Vec) => (around.others ?? []).every((o) => Math.hypot(p.x - o.at.x, p.y - o.at.y) >= c.dialR + o.r);
  // Nowhere both: over the stick where the top allows, else under it.
  return spots.find((p) => fits(p) && clear(p)) ?? (up.y - c.dialR >= safeTop ? up : down);
}
