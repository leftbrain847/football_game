/**
 * The free camera for watching (J, 2026-12-24: "in watch mode (replay or live) I'd like to be able to zoom in and out
 * and rotate the camera at ease"). It is a turn, a tilt and a zoom laid over whatever shot the TV rig gives each frame:
 * the camera orbits the rig's look point, so the shot still follows the play. Home (0, 0, 1) is the rig's shot, untouched.
 * Pure: the pointer wiring is src/client/game/free_cam.ts.
 */

export interface FreeCamConfig {
  /** Degrees turned (or tilted) per CSS pixel dragged. */
  degPerPx: number;
  /** The camera's elevation over the look point is kept inside these, degrees (never under the grass, never upside down). */
  minElevDeg: number;
  maxElevDeg: number;
  /** The camera's distance from the look point is kept inside these, metres. */
  minDistM: number;
  maxDistM: number;
  /** The camera is never lower than this, metres. */
  minHeightM: number;
  /** Zoom is kept inside these (1: the rig's distance; 2: half of it). */
  minZoom: number;
  maxZoom: number;
  /** Zoom per wheel pixel, as an exponent (zoom × e^(−deltaY × this)). */
  wheelPerPx: number;
  /** One press of a zoom button or key multiplies zoom by this. */
  stepZoom: number;
  /** One press of an arrow key turns or tilts this far, degrees. */
  stepDeg: number;
  /** Zoomed in, the look point rises toward this height (a player's middle, not his feet), metres. */
  lookHeightM: number;
}

export const DEFAULT_FREE_CAM: FreeCamConfig = {
  degPerPx: 0.3,
  minElevDeg: 2,
  maxElevDeg: 88,
  minDistM: 2.2,
  maxDistM: 160,
  minHeightM: 0.35,
  minZoom: 0.25,
  maxZoom: 16,
  wheelPerPx: 0.0015,
  stepZoom: 1.35,
  stepDeg: 15,
  lookHeightM: 1.05,
};

/** Where the free camera stands relative to the rig's shot. */
export interface FreeCam {
  /** Turn round the look point, degrees (positive: the camera goes round to its own left). */
  yawDeg: number;
  /** Tilt, degrees added to the rig's elevation (positive: higher). */
  pitchDeg: number;
  /** Zoom (1: the rig's distance). */
  zoom: number;
}

export const FREE_CAM_HOME: FreeCam = { yawDeg: 0, pitchDeg: 0, zoom: 1 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const wrap = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;

/** Has the player moved it off the rig's shot? */
export const freeCamMoved = (c: FreeCam): boolean => c.yawDeg !== 0 || c.pitchDeg !== 0 || c.zoom !== 1;

/** A drag of (`dxPx`, `dyPx`): the scene follows the finger sideways, and dragging down lifts the camera. */
export function freeCamDrag(c: FreeCam, dxPx: number, dyPx: number, cfg: FreeCamConfig = DEFAULT_FREE_CAM): FreeCam {
  return freeCamTurn(c, -dxPx * cfg.degPerPx, dyPx * cfg.degPerPx);
}

/** Turn and tilt by degrees. */
export function freeCamTurn(c: FreeCam, yawDeg: number, pitchDeg: number): FreeCam {
  return { ...c, yawDeg: wrap(c.yawDeg + yawDeg), pitchDeg: clamp(c.pitchDeg + pitchDeg, -90, 90) };
}

/** Zoom by a factor (a pinch's spread ratio, a button's step). */
export function freeCamZoom(c: FreeCam, factor: number, cfg: FreeCamConfig = DEFAULT_FREE_CAM): FreeCam {
  if (!(factor > 0) || !Number.isFinite(factor)) return c;
  return { ...c, zoom: clamp(c.zoom * factor, cfg.minZoom, cfg.maxZoom) };
}

/** A wheel turn of `deltaY` pixels (down: out). */
export const freeCamWheel = (c: FreeCam, deltaY: number, cfg: FreeCamConfig = DEFAULT_FREE_CAM): FreeCam => freeCamZoom(c, Math.exp(-deltaY * cfg.wheelPerPx), cfg);

export interface CamPoint { x: number; y: number; z: number }
export interface CamShot { pos: CamPoint; look: CamPoint; fov: number }

/**
 * The rig's `shot` as the free camera shows it. At home it is returned as it came (the same object). Otherwise the
 * camera keeps the rig's look point (raised toward a player's middle as it zooms in) and orbits it.
 */
export function freeCamShot<S extends CamShot>(shot: S, c: FreeCam, cfg: FreeCamConfig = DEFAULT_FREE_CAM): S {
  if (!freeCamMoved(c)) return shot;
  const rad = Math.PI / 180;
  const vx = shot.pos.x - shot.look.x, vy = shot.pos.y - shot.look.y, vz = shot.pos.z - shot.look.z;
  const flat = Math.hypot(vx, vz), dist0 = Math.hypot(flat, vy);
  const az = Math.atan2(vx, vz) + c.yawDeg * rad;
  const elev = clamp(Math.atan2(vy, flat) / rad + c.pitchDeg, cfg.minElevDeg, cfg.maxElevDeg) * rad;
  const dist = clamp(dist0 / c.zoom, cfg.minDistM, cfg.maxDistM);
  const lift = c.zoom > 1 && shot.look.y < cfg.lookHeightM ? (cfg.lookHeightM - shot.look.y) * (1 - 1 / c.zoom) : 0;
  const look = { x: shot.look.x, y: shot.look.y + lift, z: shot.look.z };
  const pos = {
    x: look.x + Math.sin(az) * Math.cos(elev) * dist,
    y: Math.max(cfg.minHeightM, look.y + Math.sin(elev) * dist),
    z: look.z + Math.cos(az) * Math.cos(elev) * dist,
  };
  return { ...shot, pos, look };
}
