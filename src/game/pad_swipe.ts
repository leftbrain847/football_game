/**
 * The d-pad before the snap, as a gesture (J, 2026-12-21; docs/decisions/pad_play_map.md): a tap in its middle hikes; a
 * swipe, or a press out on an arm, toward one of eight directions asks for that play (./pad_plays.ts). A swipe starting
 * in the middle, ending there or crossing it never hikes. Pure: no DOM, no clock. Screen px are CSS px, y down.
 */
import type { Vec } from '../../engine/src';
import { DEFAULT_FLICK_THROW, hikeTapped } from './flick_throw';
import type { PadDirection, PickDirection } from './pad_plays';

export interface PadSwipeConfig {
  /** HIKE's radius: only a tap that starts and ends inside it hikes. */
  hikePx: number;
  /** A finger travelling this far, start to end, is a swipe: its own way is the direction. */
  swipeMinPx: number;
  /** A press without a swipe asks for a direction only this far out from the middle (nearer is a missed HIKE). */
  pressMinPx: number;
  /** A tap or a press may wander this far. */
  tapMovePx: number;
  /** The words drawn round the d-pad when it calls plays, and how far out, px. */
  labels: Record<PadDirection, string>;
  labelPx: number;
  /** A word is this tall, and kept this far inside the screen's edges, px. */
  labelTallPx: number;
  labelEdgePx: number;
}

export const DEFAULT_PAD_SWIPE: PadSwipeConfig = {
  hikePx: DEFAULT_FLICK_THROW.hike.padR,
  swipeMinPx: 24,
  pressMinPx: 28,
  tapMovePx: DEFAULT_FLICK_THROW.tapMovePx,
  labels: {
    up: 'Deep', upRight: 'Mid', right: 'Flip ▶', downRight: 'Short+',
    down: 'Short', downLeft: 'Inside', left: '◀ Flip', upLeft: 'Outside',
  } satisfies Record<PadDirection | PickDirection, string>,
  labelPx: 66,
  labelTallPx: 12,
  labelEdgePx: 4,
};

/** The eight ways, clockwise from the right, as the screen has them. */
export const PAD_WAYS: readonly PadDirection[] = ['right', 'downRight', 'down', 'downLeft', 'left', 'upLeft', 'up', 'upRight'];

/** The way (dx, dy) points, to the nearest eighth of a turn. */
export function padWay(dx: number, dy: number): PadDirection {
  return PAD_WAYS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8]!;
}

export type PadGesture = { kind: 'hike' } | { kind: 'way'; way: PadDirection } | null;

/**
 * A finger that went down at `start` on the d-pad (middle `centre`) and lifted at `end`, having strayed `movedPx` at
 * most, after `heldMs` (`longPressMs`: from then on a still finger is moving the control, not tapping it).
 */
export function padGesture(start: Vec, end: Vec, movedPx: number, heldMs: number, centre: Vec, longPressMs: number, c: PadSwipeConfig = DEFAULT_PAD_SWIPE): PadGesture {
  const dx = end.x - start.x, dy = end.y - start.y;
  if (Math.hypot(dx, dy) >= c.swipeMinPx) return { kind: 'way', way: padWay(dx, dy) };
  // A lift with no move events in between still counts how far it went.
  if (!hikeTapped(heldMs, Math.max(movedPx, Math.hypot(dx, dy)), longPressMs, c)) return null;
  const from = Math.hypot(start.x - centre.x, start.y - centre.y);
  if (from <= c.hikePx) return Math.hypot(end.x - centre.x, end.y - centre.y) <= c.hikePx ? { kind: 'hike' } : null;
  return from >= c.pressMinPx ? { kind: 'way', way: padWay(start.x - centre.x, start.y - centre.y) } : null;
}

/** Where the word of the `way`th of `PAD_WAYS` sits (its middle): `labelPx` out, held wholly on a `screen` (a d-pad in a corner). */
export function padWordSpot(way: number, centre: Vec, screen: { w: number; h: number }, width: number, c: PadSwipeConfig = DEFAULT_PAD_SWIPE): Vec {
  const a = (way * Math.PI) / 4;
  const held = (v: number, half: number, side: number) => Math.min(side - c.labelEdgePx - half, Math.max(c.labelEdgePx + half, v));
  return { x: held(centre.x + Math.cos(a) * c.labelPx, width / 2, screen.w), y: held(centre.y + Math.sin(a) * c.labelPx, c.labelTallPx / 2, screen.h) };
}
