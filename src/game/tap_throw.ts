/**
 * Tap to throw (J, 2026-12-13, #241; docs/decisions/tap_throw.md): the default pass control. While the QB holds the ball
 * on a live pass, a tap on the field throws:
 *  - a quick tap (the finger lifts before `holdMs`) is a touch pass, thrown the moment it lifts (no double-tap wait);
 *  - a press held to `holdMs` is a bullet, thrown the moment the hold passes it (no wait for the lift);
 *  - a finger that drifts past `slopPx` is not a tap (a drag throws nothing);
 *  - a tap within `dotRadiusPx` of a receiver's leading dot (the catch point, never his body) throws to that dot's spot;
 *    anywhere else it throws to the tapped ground spot (a miss is allowed). A press held behind the QB throws nothing;
 *  - a quick tap well behind the QB, or well past a sideline, throws it away (`tapsAway`), as X does on a keyboard.
 * There is no lob and no double tap. Pure and clock-free: screen px are CSS px, field yards the offense's frame.
 */
import type { ThrowStyle, Vec } from '../../engine/src';

export interface TapThrowConfig {
  /** A press held this long (ms) is a bullet, thrown at once; a lift before it is a touch pass. */
  holdMs: number;
  /** The finger may drift this far (px) and still be a tap or a hold. */
  slopPx: number;
  /** A tap this close (px) to a receiver's leading dot snaps to that dot's spot. */
  dotRadiusPx: number;
  /** A tapped spot this many yards or more behind the QB (field y, downfield positive) throws nothing. */
  behindYds: number;
  /**
   * Throwing it away: a quick tap at least `behindYds` behind the QB (more than a tap on the man himself), or
   * `sidelineYds` past a sideline (more than a throw led a little too wide), and `clearPx` off every control's edge
   * (a thumb that just misses the d-pad is not a throw).
   */
  away: { behindYds: number; sidelineYds: number; clearPx: number };
}

export const DEFAULT_TAP_THROW: TapThrowConfig = { holdMs: 300, slopPx: 14, dotRadiusPx: 48, behindYds: 0, away: { behindYds: 2, sidelineYds: 3, clearPx: 20 } };

/** The Controls sheet's row for it on touch. */
export const TAP_AWAY_HELP = { action: 'Throw it away', how: 'Quick tap on the open grass behind your quarterback, or well past a sideline' };

/** A leading dot as the screen draws it: its field spot and where that lands on screen. */
export interface TapDot {
  receiverId: string;
  spot: Vec;
  at: Vec;
}

/** A finger still down after `heldMs` and `movedPx` from where it landed: keep waiting, throw the bullet now, or it is no tap. */
export function tapHold(heldMs: number, movedPx: number, c: TapThrowConfig = DEFAULT_TAP_THROW): 'wait' | 'bullet' | 'cancel' {
  if (movedPx > c.slopPx) return 'cancel';
  return heldMs >= c.holdMs ? 'bullet' : 'wait';
}

/**
 * The finger lifts after `heldMs` having moved `movedPx`: a touch pass for a quick tap; nothing for a drag, or for a hold
 * that already threw its bullet. (A hold whose timer never ran still throws its bullet here.)
 */
export function tapRelease(heldMs: number, movedPx: number, fired: boolean, c: TapThrowConfig = DEFAULT_TAP_THROW): ThrowStyle | null {
  if (fired || movedPx > c.slopPx) return null;
  return heldMs >= c.holdMs ? 'bullet' : 'touch';
}

/** The leading dot under a tap: the nearest within `dotRadiusPx` of it, else null. */
export function dotUnder(p: Vec, dots: readonly TapDot[], c: TapThrowConfig = DEFAULT_TAP_THROW): TapDot | null {
  let best: TapDot | null = null;
  let bestD = c.dotRadiusPx;
  for (const d of dots) {
    const dist = Math.hypot(d.at.x - p.x, d.at.y - p.y);
    if (dist <= bestD) {
      best = d;
      bestD = dist;
    }
  }
  return best;
}

/** What a tap at screen point `p` (ground spot `ground`, null off the field plane) sends: a throw to the dot's spot or the ground spot, or nothing. */
export function tapThrowInput(p: Vec, dots: readonly TapDot[], ground: Vec | null, qb: Vec, style: ThrowStyle, c: TapThrowConfig = DEFAULT_TAP_THROW): { type: 'throwAt'; x: number; y: number; style: ThrowStyle } | null {
  const dot = dotUnder(p, dots, c);
  const spot = dot ? dot.spot : ground;
  if (!spot || spot.y < qb.y - c.behindYds) return null;
  return { type: 'throwAt', x: spot.x, y: spot.y, style };
}

/**
 * Whether a quick tap at `p` (ground spot `ground`) throws the ball away: no leading dot under it, and the spot well
 * behind the QB or well past a sideline. The caller keeps taps by a control out of it (`away.clearPx`).
 */
export function tapsAway(p: Vec, dots: readonly TapDot[], ground: Vec | null, qb: Vec, widthYds: number, c: TapThrowConfig = DEFAULT_TAP_THROW): boolean {
  if (!ground || dotUnder(p, dots, c)) return false;
  return ground.y <= qb.y - c.away.behindYds || ground.x <= -c.away.sidelineYds || ground.x >= widthYds + c.away.sidelineYds;
}
