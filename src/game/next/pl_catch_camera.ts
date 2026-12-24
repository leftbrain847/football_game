/**
 * See the catch (Next gameplay, lane PL): where the camera looks while your pass is in the air. The rig keeps the ball
 * in the middle, so on a deep throw the man it is for and the spot it comes down on are off the screen until the ball
 * is on him, and you have nothing to call the catch on. This looks at him instead, let out toward the landing spot.
 * The camera's distance, angle and lens are the preset's own. Presentation only. Pure.
 */
import { distance, isReceiver, projectDisk, type PlayState, type ResolvedConfig, type Stone, type Vec } from '../../../engine/src';
import type { DefenseCameraConfig } from '../defense_camera';

export interface CatchCameraConfig {
  /** Moving between the ball and the man: `followStep`'s settings. */
  follow: DefenseCameraConfig['follow'];
  /** The look point, this share of the way from him to the landing spot. */
  leadShare: number;
  /** But never farther from him than this (yards, across and downfield), so he stays on the screen. */
  maxLeadYds: { x: number; y: number };
  /** A ball that comes down farther than this from every receiver is for nobody: the camera stays on the ball. */
  forNobodyYds: number;
}

export const CATCH_CAMERA: CatchCameraConfig = {
  follow: { easeS: 0.28, cutM: 80 },
  leadShare: 0.4,
  maxLeadYds: { x: 7, y: 4 },
  forNobodyYds: 12,
};

const clamp = (v: number, m: number): number => Math.max(-m, Math.min(m, v));

/** The man a ball in the air is for: whoever will be nearest to it when it comes down, on the route he runs (as his catch dot reads it). */
export function meantFor(state: PlayState, config: ResolvedConfig, c: CatchCameraConfig = CATCH_CAMERA): Stone | null {
  const b = state.ball;
  if (b.status !== 'inFlight') return null;
  const ticks = Math.max(0, Math.round((b.arriveMs - state.timeMs) / config.sim.tickMs));
  let best: Stone | null = null, bestYds = c.forNobodyYds;
  for (const d of state.disks) {
    if (!isReceiver(d)) continue;
    const yds = distance(projectDisk(d, config, state.losY, state.timeMs, ticks).pos, b.to);
    if (yds <= bestYds) [best, bestYds] = [d, yds];
  }
  return best;
}

/** Where to look (field yards) and whose view it is; null: the rig's own look. `aheadMs`: how far this frame is from the tick (0 or less). */
export function catchLook(state: PlayState, config: ResolvedConfig, aheadMs = 0, c: CatchCameraConfig = CATCH_CAMERA): { id: string; at: Vec } | null {
  const b = state.ball;
  if (state.phase !== 'live' || b.status !== 'inFlight' || b.lateral) return null;
  const man = meantFor(state, config, c);
  if (!man) return null;
  const at = { x: man.pos.x + (man.vel.x * aheadMs) / 1000, y: man.pos.y + (man.vel.y * aheadMs) / 1000 };
  return { id: man.id, at: { x: at.x + clamp((b.to.x - at.x) * c.leadShare, c.maxLeadYds.x), y: at.y + clamp((b.to.y - at.y) * c.leadShare, c.maxLeadYds.y) } };
}
