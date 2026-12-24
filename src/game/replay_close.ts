/**
 * The close look in a replay (J, 2026-12-13, Q0 part 2: "close zoom happens in replay and the Film Room only, never in
 * live play"; stop at faces). One man is followed from in front of him, close enough that his own share of the screen
 * picks the face level (src/game/figure_detail.ts `close`). Pure: no DOM, no clock; the 3D replay (client) calls it.
 */
import type { RenderView } from '../../engine/src';

export interface CloseConfig {
  /** From the man's feet to the camera, metres along the ground, and its height above the turf. */
  distM: number;
  heightM: number;
  /** The look point above his feet (chest and face), metres. */
  lookHeightM: number;
  /** The camera stands this many degrees round from straight in front of him (a three-quarter view). */
  sideDeg: number;
  /** The lens, degrees (vertical): a man 1.86 m at distM is then about `share` of the screen's height. */
  fovDeg: number;
  /** The camera and look point ease to the shot with this time constant, seconds (also the blend in from the TV shot). */
  easeS: number;
}

export const DEFAULT_CLOSE: CloseConfig = { distM: 2.2, heightM: 1.75, lookHeightM: 1.62, sideDeg: 25, fovDeg: 34, easeS: 0.35 };

/** Whom the close look follows: the last man to carry the ball in the play, else the man who threw (QB), else null. */
export function closeFocusOf(views: readonly Pick<RenderView, 'ball' | 'players'>[]): string | null {
  for (let i = views.length - 1; i >= 0; i--) {
    const id = views[i]!.ball.carrierId;
    if (id) return id;
  }
  return views[0]?.players.find((p) => p.role === 'QB')?.id ?? null;
}

export interface Vec3 { x: number; y: number; z: number }
/** Where a figure stands on the field (scene metres) and the way he faces (his root's yaw: 0 faces +z). */
export interface Stand { x: number; z: number; heading: number }

/** The close shot of a man standing at `s`: the camera in front of him, turned `sideDeg`, looking at his chest. `tall`: his height against an ordinary man's as drawn (`FieldPlay.heightOf`). */
export function closeShot(s: Stand, c: CloseConfig = DEFAULT_CLOSE, tall = 1): { pos: Vec3; look: Vec3; fov: number } {
  const a = s.heading + (c.sideDeg * Math.PI) / 180;
  return {
    pos: { x: s.x + Math.sin(a) * c.distM * tall, y: c.heightM * tall, z: s.z + Math.cos(a) * c.distM * tall },
    look: { x: s.x, y: c.lookHeightM * tall, z: s.z },
    fov: c.fovDeg,
  };
}

/** `from` moved toward `to` over `dtS` (exponential, time constant `tauS`; `tauS` 0 or less: all the way). */
export const easeNum = (from: number, to: number, dtS: number, tauS: number): number => (tauS > 0 ? from + (to - from) * (1 - Math.exp(-dtS / tauS)) : to);

/** How far into the close look the camera is after `dtS` more of it on (1) or off (0): 0 = the TV shot, 1 = the close shot. */
export const blendStep = (blend: number, on: boolean, dtS: number, tauS: number): number => easeNum(blend, on ? 1 : 0, dtS, tauS);

/** What the close look asks of the field (FieldPlay has both). */
export interface CloseField {
  setUnpainted(ids: ReadonlySet<string>, redraw?: boolean): void;
  setCloseFace(id: string | null): void;
}

/**
 * Put the close look on `id` (on) or take it off (off) the field. False when the build threw: the field is left as it
 * was (his unpainted choice undone), so the replay goes on and the caller only lets the button go.
 */
export function applyClose(field: CloseField, on: boolean, id: string): boolean {
  try {
    field.setUnpainted(on ? new Set([id]) : new Set(), false);
    field.setCloseFace(on ? id : null);
    return true;
  } catch {
    try { field.setUnpainted(new Set(), false); } catch { /* nothing more to undo */ }
    return false;
  }
}
