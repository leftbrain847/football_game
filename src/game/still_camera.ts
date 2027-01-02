/**
 * A camera that stands still and has everyone in the picture (J's full-play test, docs/decisions/full_play_test.md): behind
 * the offense, square to the field, as near as it can be with every man inside the free part of the screen. It is set
 * when the play lines up and only ever moves back, when a man is about to leave the picture. Presentation only.
 */
export interface P3 { x: number; y: number; z: number }
interface P2 { x: number; y: number }
/** Screen px kept free of men on each side (the card, the score, the controls). */
export interface Inset { top: number; right: number; bottom: number; left: number }
export interface StillConfig {
  /** How steeply it looks down, degrees, upright and sideways; the lens, degrees top to bottom. */
  pitchDeg: { upright: number; sideways: number };
  fovDeg: number;
  /** Yards kept round the men, and how far ahead of a running man it makes room, s. */
  marginYds: number;
  aheadS: number;
  /** A man's height, yards: his head is in the picture too. */
  tallYds: number;
  /** How quickly it moves back, s. */
  easeS: number;
}
export const STILL: StillConfig = { pitchDeg: { upright: 42, sideways: 30 }, fovDeg: 42, marginYds: 1, aheadS: 0.6, tallYds: 2.1, easeS: 0.25 };

/** What the camera button calls it. */
export const STILL_LABEL = 'Everyone';

export interface Box { lo: P2; hi: P2 }
/** The ground the men cover (yards), with room round them; `was`: never less than before. */
export function boxOf(men: readonly { pos: P2; vel?: P2 }[], was: Box | null, c: StillConfig = STILL): Box | null {
  let b = was;
  for (const m of men) for (const t of m.vel ? [0, c.aheadS] : [0]) {
    const x = m.pos.x + (m.vel?.x ?? 0) * t, y = m.pos.y + (m.vel?.y ?? 0) * t, g = c.marginYds;
    b = b ? { lo: { x: Math.min(b.lo.x, x - g), y: Math.min(b.lo.y, y - g) }, hi: { x: Math.max(b.hi.x, x + g), y: Math.max(b.hi.y, y + g) } } : { lo: { x: x - g, y: y - g }, hi: { x: x + g, y: y + g } };
  }
  return b;
}

const dot = (a: P3, b: P3): number => a.x * b.x + a.y * b.y + a.z * b.z;
/**
 * Where to stand so every point is inside the free part of the screen, as near as that allows. `ahead`: the level way
 * the offense goes. Each edge of the picture is a plane through the camera; the nearest place that is on the right side
 * of all four is a sum, not a search.
 */
export function standFor(points: readonly P3[], ahead: P3, size: { w: number; h: number }, inset: Inset, c: StillConfig = STILL): { pos: P3; look: P3; fovDeg: number } {
  const { w, h } = size, pitch = ((w < h ? c.pitchDeg.upright : c.pitchDeg.sideways) * Math.PI) / 180, len = Math.hypot(ahead.x, ahead.z) || 1;
  const a = { x: ahead.x / len, y: 0, z: ahead.z / len }, cos = Math.cos(pitch), sin = Math.sin(pitch);
  const f = { x: a.x * cos, y: -sin, z: a.z * cos }, u = { x: a.x * sin, y: cos, z: a.z * sin }, r = { x: -a.z, y: 0, z: a.x };
  const tanV = Math.tan((c.fovDeg * Math.PI) / 360), tanH = (tanV * w) / h;
  // The free part of the screen, -1 to 1 each way, as slopes.
  const right = (1 - (2 * inset.right) / w) * tanH, left = (-1 + (2 * inset.left) / w) * tanH, top = (1 - (2 * inset.top) / h) * tanV, low = (-1 + (2 * inset.bottom) / h) * tanV;
  const most = (v: (p: P3) => number): number => points.reduce((m, p) => Math.max(m, v(p)), -Infinity);
  const R = most((p) => dot(p, r) - right * dot(p, f)), L = most((p) => left * dot(p, f) - dot(p, r)), T = most((p) => dot(p, u) - top * dot(p, f)), B = most((p) => low * dot(p, f) - dot(p, u));
  const along = Math.min(-(R + L) / (right - left), -(T + B) / (top - low));
  const over = (R + right * along + (-L + left * along)) / 2, up = -B + low * along;
  // (In the middle across; the nearest man at the foot of the picture, so the room left over is up the field, where the play goes.)
  const pos = { x: r.x * over + u.x * up + f.x * along, y: r.y * over + u.y * up + f.y * along, z: r.z * over + u.z * up + f.z * along };
  return { pos, look: { x: pos.x + f.x * 10, y: pos.y + f.y * 10, z: pos.z + f.z * 10 }, fovDeg: c.fovDeg };
}

/** The camera over a snap: placed at the line-up, moved back only for a man about to leave. */
export class StillCamera {
  private box: Box | null = null;
  private at: P3 | null = null;
  private shape = '';
  constructor(private c: StillConfig = STILL) {}
  /** A new line-up: start again. */
  reset(): void { this.box = null; this.at = null; }
  /** `world`: a field spot (yards) at a height (yards) as the scene has it. */
  update(men: readonly { pos: P2; vel?: P2 }[], world: (p: P2, heightYds: number) => P3, size: { w: number; h: number }, inset: Inset, dtS: number): { pos: P3; look: P3; fovDeg: number } | null {
    this.box = boxOf(men, this.box, this.c);
    if (!this.box) return null;
    const { lo, hi } = this.box, corners = [lo, hi, { x: lo.x, y: hi.y }, { x: hi.x, y: lo.y }], zero = world({ x: 0, y: 0 }, 0), one = world({ x: 0, y: 1 }, 0);
    const to = standFor(corners.flatMap((p) => [world(p, 0), world(p, this.c.tallYds)]), { x: one.x - zero.x, y: 0, z: one.z - zero.z }, size, inset, this.c);
    const shape = `${size.w}x${size.h}`, k = this.at && shape === this.shape ? 1 - Math.exp(-dtS / this.c.easeS) : 1, from = this.at ?? to.pos;
    this.shape = shape;
    this.at = { x: from.x + (to.pos.x - from.x) * k, y: from.y + (to.pos.y - from.y) * k, z: from.z + (to.pos.z - from.z) * k };
    return { pos: this.at, look: { x: this.at.x + to.look.x - to.pos.x, y: this.at.y + to.look.y - to.pos.y, z: this.at.z + to.look.z - to.pos.z }, fovDeg: to.fovDeg };
  }
}
