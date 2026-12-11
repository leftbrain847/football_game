/**
 * The camera's one interface. The game screen, the replays and every later camera feature (the user view, saved views,
 * a reel's camera track) call these, never a camera's internals. `CameraConfig.style` picks the camera behind them:
 * - 'tv' (default): the TV all-22 broadcast camera (#253), src/game/camera_tv.ts.
 * - 'classic': the camera as it was before it, frozen, src/game/camera_classic.ts with its own config
 *   (`CLASSIC_CAMERA`, src/game/camera_classic_config.ts): the fallback, for every player in Settings.
 * Removing the TV camera is: style 'classic', then delete camera_tv.ts and point the helpers below at Classic (the
 * list is in docs/decisions/camera.md, "Removing the TV camera"). Later camera PRs add to this interface and test
 * through it once, with the default style: no test runs once per style.
 */
import * as classic from './camera_classic';
import { CLASSIC_CAMERA } from './camera_classic_config';
import * as tv from './camera_tv';
import { CAMERA_STYLES, DEFAULT_SCREEN, type BroadcastGeometry, type CameraConfig, type CameraStyle, type RigOverrides, type ScreenConfig } from './config';

// Helpers both cameras share unchanged (the same code in each; these are the TV module's copies).
export { SHOT_KINDS, CAMERA_MODES, NO_OFFSET, shotKind, framingPlay, isCarry, carryFocus, carryThreats, carryKeep, boxOf, shotVariant, rigVariant, rigConfig, screenHeights, aimOnGround, screenAcross, fitBand, centerOnBall, fitCarry } from './camera_tv';
export type { ShotKind, FramingInput, ScreenBand, CameraShot, CameraMode, GroundOffset, StandsAt } from './camera_tv';

const isClassic = (cfg: Pick<CameraConfig, 'style'>): boolean => cfg.style === 'classic';

/** The shot for this frame from the framing rule (Auto). */
export function cameraInput(i: tv.FramingInput, cfg: CameraConfig, aspect: number): tv.CameraShot {
  return isClassic(cfg) ? classic.cameraInput(i, CLASSIC_CAMERA, aspect) : tv.cameraInput(i, cfg, aspect);
}

/** An Auto shot for the player's camera choice (Tight, Wide, Auto). */
export function withCameraMode(shot: tv.CameraShot, mode: tv.CameraMode, i: tv.FramingInput, cfg: CameraConfig): tv.CameraShot {
  return isClassic(cfg) ? classic.withCameraMode(shot, mode, i, CLASSIC_CAMERA) : tv.withCameraMode(shot, mode, i, cfg);
}

/** The shot the screen hands the rig (the ball in the middle, or the carry fit). */
export function aimShot(shot: tv.CameraShot, i: tv.FramingInput, cfg: CameraConfig, trim: tv.GroundOffset, yourCarry: boolean): tv.CameraShot {
  return isClassic(cfg) ? classic.aimShot(shot, i, CLASSIC_CAMERA, trim, yourCarry) : tv.aimShot(shot, i, cfg, trim, yourCarry);
}

/** The ball-centering loop's next correction, from where the rig really looked. */
export function ballTrimStep(trim: tv.GroundOffset, i: tv.FramingInput, shot: { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number } }, dtS: number, cfg: CameraConfig): tv.GroundOffset {
  return isClassic(cfg) ? classic.ballTrimStep(trim, i, shot, dtS, CLASSIC_CAMERA) : tv.ballTrimStep(trim, i, shot, dtS, cfg);
}

/** The overrides the screen builds its rig from (`rigConfig(BROADCAST, { ...rigFor(cfg) })`): each camera's own. */
export function rigFor(cfg: CameraConfig): RigOverrides {
  return isClassic(cfg) ? CLASSIC_CAMERA.rig : cfg.rig;
}

/** The rig's variant for the screen to build it with (`rigVariant`), from each camera's own config. */
export function rigVariantFor(cfg: CameraConfig): 'auto' | 'behind' | 'sideline' | 'endzone' {
  return isClassic(cfg) ? classic.rigVariant(CLASSIC_CAMERA) : tv.rigVariant(cfg);
}

/** The shot the rig takes at this aspect (`shotVariant`; 'behind' runs the ball-centering loop), from each camera's own config. */
export function shotVariantFor(cfg: CameraConfig, aspect: number): 'behind' | 'sideline' | 'endzone' {
  return isClassic(cfg) ? classic.shotVariant(CLASSIC_CAMERA, aspect) : tv.shotVariant(cfg, aspect);
}

/** How a quick shot (a run's box) is reached: the rig's easing swapped for `quickEaseS` for `quickMs`, from each camera's own config. */
export function quickFor(cfg: CameraConfig): { quickMs: number; quickEaseS: number } {
  const f = isClassic(cfg) ? CLASSIC_CAMERA.frame : cfg.frame;
  return { quickMs: f.quickMs, quickEaseS: f.quickEaseS };
}

/**
 * The camera the user view stands on (src/game/user_view.ts: its zoom is this distance times, its tilt on this
 * elevation), for this aspect; null under Classic, which has no such camera: there the user view is off and the
 * screen shows Wide (`withCameraMode(..., 'wide', ...)`) in place of a saved view.
 */
export function viewBasis(cfg: CameraConfig, aspect: number): BroadcastGeometry | null {
  return isClassic(cfg) ? null : tv.broadcastGeometry(cfg, aspect);
}

/** How far back along a line of sight the camera can stand before the stands (`standsClearM`); Classic has no stands model: `wantM`. */
export function standsClear(cfg: CameraConfig, at: tv.StandsAt, away: { x: number; z: number }, elevDeg: number, wantM: number): number {
  return isClassic(cfg) ? wantM : tv.standsClearM(cfg, at, away, elevDeg, wantM);
}

/** The config with another camera style. */
export function withCameraStyle(cfg: CameraConfig, style: CameraStyle): CameraConfig {
  return style === cfg.style ? cfg : { ...cfg, style };
}

/**
 * The config with the style this page runs: the query string's (`?camera=classic` or `tv`, for a tester comparing)
 * wins over everything; then a config set to 'classic' (the break glass: it reaches every player, even one who once
 * picked TV in Settings); then the player's Settings choice (`chosen`, null when never set); then the config's own.
 */
export function cameraFromQuery(cfg: CameraConfig, search: string, chosen: CameraStyle | null = null): CameraConfig {
  const fallback = cfg.style === 'classic' ? 'classic' : chosen ?? cfg.style;
  return withCameraStyle(cfg, cameraStyleFromQuery(search, fallback));
}

/**
 * The screen settings a page runs a camera with: the caller's (or the defaults) with the page's camera style applied
 * (`cameraFromQuery`: the `?camera=` flag, else the player's Settings choice). Every 3D view (the game screen, the
 * pause menu's replay, Film Room's Watch in 3D) goes through this, so the choice holds everywhere.
 */
export function screenForPage(screen: ScreenConfig | undefined, search: string, chosen: CameraStyle | null = null): ScreenConfig {
  return withCamera(screen ?? DEFAULT_SCREEN, search, chosen);
}

/**
 * The screen settings a 3D replay runs with. Handed the game's (the pause menu's replay): its camera as it is, so the
 * replay matches the game it came from (Settings is not read again; `chosen` is not called). Opened on its own (Film
 * Room's Watch in 3D): the defaults with the page's style (`screenForPage`, `chosen()` the player's Settings choice).
 */
export function replayScreen(screen: ScreenConfig | undefined, search: string, chosen: () => CameraStyle | null): ScreenConfig {
  return screen ? withCamera(screen, search, null) : withCamera(DEFAULT_SCREEN, search, chosen());
}

function withCamera(S: ScreenConfig, search: string, chosen: CameraStyle | null): ScreenConfig {
  const camera = cameraFromQuery(S.camera, search, chosen);
  return camera === S.camera ? S : { ...S, camera };
}

/** The style a page's query string asks for (`?camera=classic`); anything else, or none, is `fallback` (the config's). */
export function cameraStyleFromQuery(search: string, fallback: CameraStyle): CameraStyle {
  let v: string | null = null;
  try { v = new URLSearchParams(search).get('camera'); } catch { v = null; }
  return (CAMERA_STYLES as readonly string[]).includes(v ?? '') ? (v as CameraStyle) : fallback;
}
