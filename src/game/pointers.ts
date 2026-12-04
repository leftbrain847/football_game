/**
 * Seeing the whole play when the camera is close (J, 2026-12-04): edge pointers for receivers the frame leaves out,
 * and an all-22 radar. Pure: screen px in, markers and radar dots out (src/client/game draws them on the overlay
 * canvas and as SVG data). Tested in test/game/pointers.test.ts.
 *
 * - **Edge pointers** (on by default): every eligible receiver off the screen gets a small arrow at the screen's edge
 *   on the line from the screen's centre to him, gold while his catch dot is lit. A slingshot pull whose aim goes
 *   off the screen toward a pointer (seen from the passer) throws to that receiver's catch dot (`aimAtPointer`).
 * - **Radar** (a toggle in the gear sheet): a corner mini-field round the line of scrimmage with all 22 as dots and
 *   the lit catch dots; tap a receiver there to throw to him.
 */
import type { Vec } from '../../engine/src';

export interface PointerConfig {
  /** Markers sit this far in from the screen's edge (px)… */
  marginPx: number;
  /** …and clear of the top bar (score bug, buttons) by this much (px). */
  topPx: number;
  /** …and of the bottom controls by this much (px). */
  bottomPx: number;
  /** A catch dot this open (0–1) or more lights his pointer. */
  litOpen: number;
  /** An aim off the screen within this angle of a pointer (degrees, seen from the screen's centre) throws to him. */
  aimTolDeg: number;
  /** The arrow, a lit one, and the disc behind it. */
  colors: { plain: string; lit: string; back: string };
}

export interface RadarConfig {
  /** The radar's window on the field: yards behind and past the line of scrimmage. */
  behindYds: number;
  pastYds: number;
  /** Its size on screen (px across; tall by the window's shape, at most `maxHeightPx`). */
  widthPx: number;
  maxHeightPx: number;
  /** Dot radius (px) and a tap's reach to a receiver (px). */
  dotPx: number;
  tapPx: number;
  key: string;
}

export const POINTERS: PointerConfig = { marginPx: 16, topPx: 132, bottomPx: 150, litOpen: 0.5, aimTolDeg: 24, colors: { plain: '#f4f6fa', lit: '#ffc93c', back: 'rgba(8,11,16,0.62)' } };
export const RADAR: RadarConfig = { behindYds: 12, pastYds: 38, widthPx: 104, maxHeightPx: 104, dotPx: 3.2, tapPx: 14, key: 'football-game.radar.v1' };

export interface ScreenPoint {
  id: string;
  x: number;
  y: number;
  /** The point is behind the camera (its projection is flipped). */
  behind?: boolean;
  lit: boolean;
}

export interface EdgeMarker {
  id: string;
  x: number;
  y: number;
  /** Which way the arrow points (radians, screen: 0 = right, π/2 = down). */
  angle: number;
  lit: boolean;
}

/**
 * A projected point (normalised device coordinates, as three.js `Vector3.project` gives them: x, y in -1..1 on the
 * screen, z > 1 behind the camera) in screen px (y down), and whether it is behind the camera.
 */
export function ndcToScreen(ndc: { x: number; y: number; z: number }, w: number, h: number): { at: Vec; behind: boolean } {
  return { at: { x: ((ndc.x + 1) / 2) * w, y: ((1 - ndc.y) / 2) * h }, behind: ndc.z > 1 };
}

/** The safe box the markers live on: the screen less the margins and the top and bottom bars. */
const box = (w: number, h: number, c: PointerConfig) => ({ x0: c.marginPx, x1: w - c.marginPx, y0: Math.min(h / 2, c.topPx), y1: Math.max(h / 2, h - c.bottomPx) });

/** A marker at the safe box's edge for every point off the screen, on the line from the centre toward him. */
export function edgePointers(points: readonly ScreenPoint[], w: number, h: number, c: PointerConfig = POINTERS): EdgeMarker[] {
  const b = box(w, h, c);
  const cx = w / 2, cy = h / 2;
  const out: EdgeMarker[] = [];
  for (const p of points) {
    let dx = p.x - cx, dy = p.y - cy;
    if (p.behind) { dx = -dx; dy = -dy; }
    const inside = !p.behind && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
    if (inside || (dx === 0 && dy === 0)) continue;
    // Scale the ray to the box's edge.
    const sx = dx > 0 ? (b.x1 - cx) / dx : dx < 0 ? (b.x0 - cx) / dx : Infinity;
    const sy = dy > 0 ? (b.y1 - cy) / dy : dy < 0 ? (b.y0 - cy) / dy : Infinity;
    const k = Math.min(sx, sy);
    out.push({ id: p.id, x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx), lit: p.lit });
  }
  return out;
}

/**
 * The receiver a slingshot aim goes to when the aim lands off the screen toward his pointer: the marker nearest in
 * angle as seen from the passer on the screen (`from`), within `aimTolDeg`; null for an aim on the screen.
 */
export function aimAtPointer(aim: Vec, from: Vec, w: number, h: number, markers: readonly EdgeMarker[], c: PointerConfig = POINTERS): string | null {
  if (aim.x >= 0 && aim.x <= w && aim.y >= 0 && aim.y <= h) return null;
  const a = Math.atan2(aim.y - from.y, aim.x - from.x);
  let best: { id: string; off: number } | null = null;
  for (const m of markers) {
    let off = Math.abs(Math.atan2(m.y - from.y, m.x - from.x) - a);
    if (off > Math.PI) off = 2 * Math.PI - off;
    if (off <= (c.aimTolDeg * Math.PI) / 180 && (!best || off < best.off)) best = { id: m.id, off };
  }
  return best?.id ?? null;
}

export interface RadarDot {
  id: string;
  x: number;
  y: number;
  side: 'offense' | 'defense';
  /** An eligible receiver (tap to throw). */
  receiver: boolean;
  ball: boolean;
  lit: boolean;
}

export interface RadarView {
  w: number;
  h: number;
  /** The line of scrimmage's height on the radar (px from the top). */
  losPx: number;
  dots: RadarDot[];
  /** Lit catch dots. */
  spots: Vec[];
}

/**
 * The radar's picture (px, y down: downfield is up): a window of the field round the line of scrimmage, the whole
 * width, every player clamped into it, and the catch dots open enough to light.
 */
export function radarView(
  players: readonly { id: string; pos: Vec; side: 'offense' | 'defense'; role: string }[],
  carrierId: string | null,
  losY: number,
  widthYds: number,
  dots: readonly { receiverId: string; at: Vec; open: number }[],
  r: RadarConfig = RADAR,
  c: PointerConfig = POINTERS,
): RadarView {
  const spanY = r.behindYds + r.pastYds;
  const k = r.widthPx / Math.max(1, widthYds);
  const h = Math.min(r.maxHeightPx, spanY * k);
  const ky = h / spanY;
  const at = (p: Vec) => ({ x: Math.max(0, Math.min(r.widthPx, p.x * k)), y: Math.max(0, Math.min(h, (losY + r.pastYds - p.y) * ky)) });
  const lit = new Set(dots.filter((d) => d.open >= c.litOpen).map((d) => d.receiverId));
  return {
    w: r.widthPx,
    h,
    losPx: r.pastYds * ky,
    dots: players.map((p) => ({ id: p.id, ...at(p.pos), side: p.side, receiver: p.side === 'offense' && (p.role === 'WR' || p.role === 'TE' || p.role === 'RB'), ball: p.id === carrierId, lit: lit.has(p.id) })),
    spots: dots.filter((d) => d.open >= c.litOpen).map((d) => at(d.at)),
  };
}

/** The receiver under a tap on the radar (px in its box), within `tapPx`, nearest first. */
export function radarPick(v: RadarView, tap: Vec, r: RadarConfig = RADAR): string | null {
  let best: { id: string; d: number } | null = null;
  for (const d of v.dots) {
    if (!d.receiver) continue;
    const dist = Math.hypot(d.x - tap.x, d.y - tap.y);
    if (dist <= r.tapPx && (!best || dist < best.d)) best = { id: d.id, d: dist };
  }
  return best?.id ?? null;
}
