import type { DiskRole } from './disk';
import { DEFAULT_HEIGHT, type HeightConfig } from './height';

/** A player's body. */
export interface Body {
  heightIn: number;
  weightLb: number;
}

/**
 * Size and weight in contact. A player's mass is how far his weight is from his role's `neutral` body, in units of
 * `lbPerUnit` (clamped to ±`maxUnits`); a player at his role's neutral weight, or with no body given, plays exactly as
 * before. Mass adds to each side's power in a block, to the tackler's chance and against it (the carrier's mass,
 * plus his momentum: mass times the share of his top speed he's carrying), to forward progress at the tackle, and to
 * the contact moves (truck, stiff-arm).
 */
export interface BodyConfig {
  neutral: Record<DiskRole, Body>;
  lbPerUnit: number;
  maxUnits: number;
  /** Block power per unit of mass (run blocks, pass blocks). */
  block: { run: number; pass: number };
  /** Tackle chance per unit: the tackler's mass adds, the carrier's mass and his momentum (mass × speed share) subtract. */
  tackle: { tacklerMass: number; carrierMass: number; carrierMomentum: number };
  /** Forward progress at the tackle per unit of (carrier mass − tackler mass), in yards. */
  fallPerUnitYds: number;
  /**
   * Contact moves (truck, stiff-arm): chance per unit (`lbPerUnit`, clamped to ±`maxUnits`) of the two men's real
   * weight difference, carrier − tackler (a man with no body weighs his role's neutral). Unlike the rest of `body`,
   * this compares the two men with each other, not each with his own position: a 235 lb back against a 195 lb corner
   * is a full unit up, whatever is usual for either position. Plus `momentum` times the share of his top speed the
   * carrier is carrying (a back at a stop trucks nobody).
   */
  moves: { truck: number; stiffArm: number; momentum: number };
  /** Height in play (`config/height.ts`): every strength 0 by default. */
  height: HeightConfig;
}

export const DEFAULT_BODY: BodyConfig = {
  neutral: {
    QB: { heightIn: 75, weightLb: 222 },
    RB: { heightIn: 70.5, weightLb: 214 },
    WR: { heightIn: 72.5, weightLb: 200 },
    TE: { heightIn: 77, weightLb: 252 },
    OL: { heightIn: 77, weightLb: 314 },
    DEF: { heightIn: 73, weightLb: 210 },
    DL: { heightIn: 76, weightLb: 290 },
    LB: { heightIn: 74, weightLb: 240 },
    CB: { heightIn: 71.5, weightLb: 193 },
    S: { heightIn: 72.5, weightLb: 205 },
  },
  lbPerUnit: 40,
  maxUnits: 3,
  block: { run: 0.12, pass: 0.1 },
  tackle: { tacklerMass: 0.012, carrierMass: 0.006, carrierMomentum: 0.012 },
  fallPerUnitYds: 0.35,
  moves: { truck: 0.16, stiffArm: 0.06, momentum: 0.1 },
  height: DEFAULT_HEIGHT,
};
