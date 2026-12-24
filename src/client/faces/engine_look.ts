/**
 * 3d_engine 0.50 draws every figure a little differently by default: limbs that keep their width as they bend
 * (`JOINT_SKIN`) and a planted knee that never goes straight (`MOTION.plant.minKnee`). Neither has been looked at in this
 * game, or timed on a phone, so both stay as they were before 0.50 until J picks them. Runs before any figure is made:
 * everything that builds one loads its assets through assets.ts.
 */
import { JOINT_SKIN } from '3d_engine/joint_skin.js';
import { MOTION } from '3d_engine/motion_state.js';

export interface EngineLook {
  /** Limbs keep their width at a bend (a shader change on every figure). */
  jointSkin: boolean;
  /** The least bend a planted knee keeps, degrees (3d_engine's own default is 8). */
  minKneeDeg: number;
}

export const ENGINE_LOOK: EngineLook = { jointSkin: false, minKneeDeg: 0 };

export function applyEngineLook(look: EngineLook = ENGINE_LOOK): void {
  JOINT_SKIN.on = look.jointSkin;
  MOTION.plant.minKnee = look.minKneeDeg;
}
