/**
 * The player's hands on the camera while the game runs (J, 2026-12-31; docs/decisions/camera.md): on open field, a swipe
 * sideways turns it (camera_dial.ts `swipeYaw`), a swipe up or down raises or lowers it, two fingers pulled apart or
 * together zoom, and two fingers slid up or down move the field up or down the screen. What the hands set is a whole
 * framing (`CamAdjust`, the Adjust camera sliders' own three numbers), so it saves into a Custom view as it is.
 *
 * Presentation only. Pure: screen px are CSS px, y down.
 */
import type { Vec } from '../../engine/src';
import { CAM_ADJUST, clampTo, sliderRange, type CamAdjust } from './camera_adjust';

export interface CameraHandsConfig {
  /** Metres the camera rises per pixel a finger goes up the screen. */
  heightMPerPx: number;
  /** Two fingers have to pull or slide this far (px) before the camera follows; whichever comes first is what that touch does. */
  lockPx: number;
  /** While one of them is on a man or a dot, which has its own job for a finger, both have to have moved this far (px). */
  bothPx: number;
  /** The camera never comes nearer the ground than this, metres. */
  minEyeM: number;
  /** Two fingers slid the screen's whole height move the field this many percent of it. */
  slidePct: number;
  /** Where the look point can be slid to, percent up the screen. */
  los: { min: number; max: number };
  /** A press on a view's button this long (ms) saves the camera into it. */
  saveHoldMs: number;
  words: { empty: string; saved: string };
}

export const CAMERA_HANDS: CameraHandsConfig = {
  heightMPerPx: 0.1,
  lockPx: 14,
  bothPx: 6,
  minEyeM: 3,
  slidePct: 100,
  los: { min: 5, max: 90 },
  saveHoldMs: 500,
  words: { empty: 'is empty: hold it to save this camera', saved: 'Saved to' },
};

/** Which way a finger that just became a swipe goes: it keeps to it, so a slanted swipe never does both. */
export const swipeAxis = (dx: number, dy: number): 'turn' | 'height' => (Math.abs(dx) >= Math.abs(dy) ? 'turn' : 'height');

/** Held in `lo..hi`, or as far out as `was` already is (an old save past the range is never pulled in by a touch). */
const hold = (v: number, lo: number, hi: number, was: number): number => clampTo(v, Math.min(lo, was), Math.max(hi, was));

/** `a` raised by a finger `upPx` up the screen; `restM`: how high the camera stands with no height added, metres. */
export function raised(a: CamAdjust, upPx: number, restM: number, c: CameraHandsConfig = CAMERA_HANDS): CamAdjust {
  const r = sliderRange(CAM_ADJUST.height);
  return { ...a, heightM: hold(a.heightM + upPx * c.heightMPerPx, Math.max(r.min, c.minEyeM - restM), r.max, a.heightM) };
}

export const spreadOf = (p: Vec, q: Vec): number => Math.hypot(p.x - q.x, p.y - q.y);
export const midOf = (p: Vec, q: Vec): Vec => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });

export type PairKind = 'zoom' | 'slide' | 'turn';
/**
 * What two fingers are doing since they landed: nothing yet, a pull (zoom), a slide up or down, or going sideways together
 * (a turn, as one finger's). The second one always has to move: a finger that only rests or taps is no pair. `busy`: one of
 * them landed on a man or a dot, so both have to.
 */
export function pairKind(from: readonly [Vec, Vec], now: readonly [Vec, Vec], busy = false, c: CameraHandsConfig = CAMERA_HANDS): PairKind | null {
  const pull = Math.abs(spreadOf(...now) - spreadOf(...from)), m = midOf(...from), n = midOf(...now), slide = Math.abs(n.y - m.y), turn = Math.abs(n.x - m.x);
  if (spreadOf(from[1], now[1]) < c.bothPx || (busy && spreadOf(from[0], now[0]) < c.bothPx)) return null;
  if (Math.max(pull, slide, turn) < c.lockPx) return null;
  return pull >= slide && pull >= turn ? 'zoom' : slide >= turn ? 'slide' : 'turn';
}

/** `a` zoomed by fingers `from` px apart now `to` px apart (apart: closer in). */
export function pulled(a: CamAdjust, from: number, to: number): CamAdjust {
  const r = sliderRange(CAM_ADJUST.zoom);
  return { ...a, zoom: hold(a.zoom * (Math.max(1, from) / Math.max(1, to)), r.min, r.max, a.zoom) };
}

/** `a` just zoomed from `wasZoom` (`restM`: how high the camera stood then with no height added): a camera lowered from far out is kept off the ground nearer in. */
export const grounded = (a: CamAdjust, wasZoom: number, restM: number, c: CameraHandsConfig = CAMERA_HANDS): CamAdjust => ({ ...a, heightM: Math.max(a.heightM, c.minEyeM - restM * (a.zoom / Math.max(1e-6, wasZoom))) });

/** `a` with the field slid `upPx` up a screen `h` px tall. */
export const slid = (a: CamAdjust, upPx: number, h: number, c: CameraHandsConfig = CAMERA_HANDS): CamAdjust => ({ ...a, losPct: hold(a.losPct + (upPx / Math.max(1, h)) * c.slidePct, c.los.min, c.los.max, a.losPct) });

/** `share` of the way from `rest` to `set` (1: as the hands left it, 0: the picked view): the zoom by ratio, the rest straight. */
export function between(rest: CamAdjust, set: CamAdjust, share: number): CamAdjust {
  if (share >= 1) return set;
  if (share <= 0) return rest;
  const mix = (a: number, b: number): number => a + (b - a) * share;
  return { zoom: rest.zoom * Math.pow(set.zoom / rest.zoom, share), heightM: mix(rest.heightM, set.heightM), losPct: mix(rest.losPct, set.losPct) };
}
