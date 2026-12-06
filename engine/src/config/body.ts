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
  /** Real bodies that take up room (`sim/collide.ts`). */
  collision: CollisionConfig;
}

/**
 * Bodies in space (J, 2026-12-06: "the interactions between players are too imprecise"). Every player is a circle the
 * size of his real body seen from above (shoulders and pads), and no two circles overlap: each live tick ends with a
 * separation step that pushes overlapping men apart, the lighter and slower one more. Blocks engage when the two
 * bodies meet, a tackle reaches the two bodies plus an arm, and a carrier steers round the bodies in his way.
 * Off (`enabled: false`): the disks of before (tackles by `yac.tackle.reachYds`, blocks by the disks' radii).
 */
export interface CollisionConfig {
  enabled: boolean;
  /** Body radius at his role's neutral weight, in yards (half his width across the shoulder pads). */
  radiusYds: Record<DiskRole, number>;
  /** Added per lb over his role's neutral weight (taken off under it), in yards. */
  perLbYds: number;
  /** No body is narrower / wider than this, in yards. */
  minRadiusYds: number;
  maxRadiusYds: number;
  /**
   * A block engages when the two bodies are this close (both radii + this), in yards: hands on, arms extended
   * (about half a yard: a lineman's punch lands before the pads meet).
   */
  contactMarginYds: number;
  /**
   * A blocker on his way to his man blocks another free rusher he meets only if that one is in his way: within this
   * cosine of his line to his man (0.5 = 60° either side). So a pulling guard runs past the tackle over him.
   */
  meetConeCos: number;
  /**
   * A gap scheme's puller (`run.plays[].pullers`) whose man is more than `lateralYds` across from him while he's
   * still behind the line runs along `depthYds` behind it until he's level with his man, then turns up, and blocks
   * only a man who crosses his path on the way (bodies would stop him running through the line).
   */
  pull: { lateralYds: number; depthYds: number };
  /** A tackler's arms: he gets hold of the carrier from both radii + this, center to center, in yards. 1.0 (2026-12-06, after the review fixes: 1.05 gave 21.9 ppg and 4.03 a carry over 40 league games, 0.95 28.4 and 4.76; 1.0 25.9 and 4.43). */
  armYds: number;
  /** A sacker's arms on the passer, the same way, in yards. */
  sackArmYds: number;
  /**
   * Who gives way in an overlap: each man's push is shared by inertia, his weight × (1 + `momentumPerMps` × his speed),
   * × `engagedFactor` while he's locked in a block (the pair anchors each other).
   */
  momentumPerMps: number;
  engagedFactor: number;
  /** Passes of the separation step a tick (a pile settles over a few). */
  iterations: number;
  /** Overlaps smaller than this are left alone, in yards. */
  slopYds: number;
  /**
   * A defender in coverage gives way to a receiver on his route (contact past the line is illegal before the ball is
   * thrown, and it keeps the passer's read of where a receiver will be exact).
   */
  receiverRight: boolean;
  /** Teammates on offense bump each other only once someone carries the ball (never the passer); defenders always. */
  offenseTeammates: boolean;
  defenseTeammates: boolean;
  /**
   * The carrier steers round bodies in his way (teammates, blocks, men on the ground): any body within
   * `lookaheadYds` ahead whose center is inside both radii + `clearYds` of his line pushes his aim aside by `weight`.
   */
  avoid: { lookaheadYds: number; clearYds: number; weight: number };
}

/** Body radii (yd): half the width across the shoulder pads, from listed shoulder widths of about 22–26 in. */
export const DEFAULT_COLLISION: CollisionConfig = {
  enabled: true,
  radiusYds: { QB: 0.33, RB: 0.33, WR: 0.31, TE: 0.35, OL: 0.37, DEF: 0.32, DL: 0.36, LB: 0.34, CB: 0.31, S: 0.32 },
  // Width grows about as the cube root of weight: r / (3 × weight) ≈ 0.33 / 630 per lb.
  perLbYds: 0.0005,
  minRadiusYds: 0.26,
  maxRadiusYds: 0.48,
  contactMarginYds: 0.5,
  meetConeCos: 0.5,
  pull: { lateralYds: 2.5, depthYds: 0.5 },
  armYds: 1.0,
  sackArmYds: 1.1,
  momentumPerMps: 0.15,
  engagedFactor: 3,
  iterations: 3,
  slopYds: 0.005,
  receiverRight: true,
  offenseTeammates: true,
  defenseTeammates: true,
  avoid: { lookaheadYds: 3, clearYds: 0.2, weight: 2 },
};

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
  collision: DEFAULT_COLLISION,
};
