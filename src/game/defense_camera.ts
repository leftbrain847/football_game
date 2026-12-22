/**
 * Two camera options for the snaps where you play defense (J, 2026-12-21; docs/decisions/camera.md): stand behind the
 * defense (the shot turned half way round its look point), and My player (a tight shot centred on the man you control).
 * Both start off, which leaves defense as it was, and neither touches your offense, watching, a replay or Classic.
 * Presentation only. Pure.
 */
import { CAMERA_PRESETS, type CameraPresetId } from './camera_presets';
import { nextView, type CustomViews, type ViewStep } from './custom_views';
import type { CamAdjust } from './camera_adjust';
import type { RadarView } from './pointers';

export interface DefenseCameraConfig {
  /** Behind the defense: a device with nothing stored, how far round the look point the camera goes (degrees), and `sideLine` on or off. */
  flip: { default: boolean; turnDeg: number; mirrorLine: boolean };
  /** My player: its name on the camera button, a device with nothing stored, and its zoom, height and line (Tight's numbers), as seen from behind the defense. */
  player: CamAdjust & { label: string; default: boolean };
  /** Moving to another man: the way left shrinks to about a third every `easeS` seconds; farther than `cutM` metres it cuts. */
  follow: { easeS: number; cutM: number };
}

export const DEFENSE_CAMERA: DefenseCameraConfig = {
  flip: { default: false, turnDeg: 180, mirrorLine: true },
  player: { label: 'My player', default: false, zoom: 0.26, heightM: 1, losPct: 33 },
  follow: { easeS: 0.2, cutM: 60 },
};

/** A stored on/off back as one; anything but '1' or '0': `fallback`. */
export const parseOnOff = (raw: unknown, fallback: boolean): boolean => (raw === '1' ? true : raw === '0' ? false : fallback);

type P3 = { x: number; y: number; z: number };
/** Who the camera is on (null: nobody yet, the rig's own look point) and how far it still is from him (metres on the ground). */
export interface Follow { id: string | null; at: { x: number; z: number }; off: { x: number; z: number } }

/**
 * Where up the screen the look point goes (%), for the side the camera is on. A line position is set for a camera behind
 * whoever it looks at: most of the screen is then what he faces. From the other side the same third would be empty field
 * behind him with the play off the bottom, so there it is taken from the top. The ball is seen from behind the offense
 * (so mirrored when flipped); your man from behind the defense (so mirrored when not).
 */
export function sideLine(losPct: number, flipped: boolean, onPlayer: boolean, c: DefenseCameraConfig = DEFENSE_CAMERA): number {
  return c.flip.mirrorLine && flipped !== onPlayer ? 100 - losPct : losPct;
}

/** The next frame on `id`, standing at `on`: exactly on him, but for what is left of the way from the man before. */
export function followStep(prev: Follow | null, id: string | null, on: { x: number; z: number }, dtS: number, c: DefenseCameraConfig = DEFENSE_CAMERA): Follow {
  let off = !prev ? { x: 0, z: 0 } : prev.id === id ? prev.off : { x: prev.at.x - on.x, z: prev.at.z - on.z };
  if (Math.hypot(off.x, off.z) > c.follow.cutM) off = { x: 0, z: 0 };
  const left = Math.exp(-Math.max(0, dtS) / Math.max(1e-6, c.follow.easeS));
  off = { x: off.x * left, z: off.z * left };
  return { id, at: { x: on.x + off.x, z: on.z + off.z }, off };
}

/** The rig's shot moved to look at `at`, from the same side. */
export function shotOn(shot: { pos: P3; look: P3 }, at: { x: number; z: number }): { pos: P3; look: P3 } {
  const dx = at.x - shot.look.x, dz = at.z - shot.look.z;
  return { pos: { x: shot.pos.x + dx, y: shot.pos.y, z: shot.pos.z + dz }, look: { x: at.x, y: shot.look.y, z: at.z } };
}

/** The camera button on your defense: Tight → Medium → Wide → My player → each used Custom slot → Tight. */
export function nextDefenseView(mode: CameraPresetId, v: CustomViews, onPlayer: boolean): ViewStep | { kind: 'player' } {
  const last = CAMERA_PRESETS.list[CAMERA_PRESETS.list.length - 1]!.id;
  if (onPlayer) return nextView(last, { ...v, pick: null });
  return v.pick === null && mode === last ? { kind: 'player' } : nextView(mode, v);
}

/** The radar turned half way round, as the field is from behind the defense. */
export function turnedRadar(v: RadarView): RadarView {
  const turn = <T extends { x: number; y: number }>(p: T): T => ({ ...p, x: v.w - p.x, y: v.h - p.y });
  return { ...v, losPx: v.h - v.losPx, dots: v.dots.map(turn), spots: v.spots.map(turn) };
}
