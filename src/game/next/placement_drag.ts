/**
 * Ball placement on tap to pass (lane QB2, docs/decisions/ball_placement.md): press on a receiver's dot, drag a little
 * the way you want the ball off him, and let go: a touch pass there. Keep holding and it leaves as a bullet. Back to
 * where the finger landed: nothing is thrown. The drag only moves the spot of the same `throwAt` a tap sends; a finger
 * that never drags is a tap, untouched. Pure: screen px are CSS px, field yards the offense's frame.
 */
import type { Vec } from '../../../engine/src';
import { screenToField } from '../camera_dial';

export interface PlacementDragConfig {
  /** Dragged this far (px) the ball is as far off him as it goes. */
  fullPx: number;
  /** Off him at the shortest drag that counts, and at the longest, in yards. */
  minYds: number;
  maxYds: number;
  /** A dragged finger still down this long after it landed (ms) throws a bullet at once. */
  bulletMs: number;
  /** The spot stays this far inside the sidelines (yards). */
  sidelineYds: number;
}

export const DEFAULT_PLACEMENT_DRAG: PlacementDragConfig = { fullPx: 64, minYds: 0.8, maxYds: 2.2, bulletMs: 650, sidelineYds: 0.5 };

/** The help sheet's row, and what the line under the score adds as you drop back: only while the feature is on. */
export const PLACEMENT_HELP = { action: 'Place the ball', how: 'Press a glowing dot, drag a little and let go: ahead of his run leads him, behind it is a back shoulder ball. Pull it away from his man. Keep holding for a bullet; slide back to where you started to call it off' };
export const PLACEMENT_HINT = 'Throw when a dot lights up · drag off it to place the ball';

/** How far off his dot a drag of `(dx, dy)` screen px puts the ball, in field yards; `null` within `slopPx`: no drag. */
export function placementOffset(dx: number, dy: number, slopPx: number, yawDeg: number, c: PlacementDragConfig = DEFAULT_PLACEMENT_DRAG): Vec | null {
  const px = Math.hypot(dx, dy);
  if (!(px > slopPx)) return null;
  const share = Math.min(1, (px - slopPx) / Math.max(1, c.fullPx - slopPx));
  const yds = c.minYds + (c.maxYds - c.minYds) * share;
  const f = screenToField({ x: dx / px, y: -dy / px }, yawDeg);
  return { x: f.x * yds, y: f.y * yds };
}

/** The spot a drag off the dot at `dot` throws to, held inside the sidelines. */
export function placementSpot(dot: Vec, off: Vec, widthYds: number, c: PlacementDragConfig = DEFAULT_PLACEMENT_DRAG): Vec {
  return { x: Math.min(widthYds - c.sidelineYds, Math.max(c.sidelineYds, dot.x + off.x)), y: dot.y + off.y };
}

/** What the screen says as a placed ball leaves (`''`: nothing worth a word). */
export function placementWords(place: { kind: 'lead' | 'backShoulder' | 'side' | 'sitting'; height: 'high' | 'chest' | 'low'; asked: boolean } | undefined): string {
  if (!place) return '';
  const where = !place.asked ? '' : { lead: 'Lead', backShoulder: 'Back shoulder', side: 'Away', sitting: 'Away' }[place.kind];
  const height = place.height === 'chest' ? '' : place.height;
  if (!where) return height ? height[0]!.toUpperCase() + height.slice(1) : '';
  return height ? `${where}, ${height}` : where;
}
