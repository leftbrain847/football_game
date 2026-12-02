import { DEFAULT_EPA_TABLE, type EpaTable } from './epa';

/** Weights of the per-receiver openness score. */
export interface OpennessWeights {
  /** Weight on separation from the nearest defender (yards). */
  separation: number;
  /** Weight on the negated closing speed of the nearest defender (yd/s). */
  closingSpeed: number;
  /** Weight on leverage (receiver between defender and target point, −1…1). */
  leverage: number;
  /** Penalty weight on ball flight time (s). */
  flightTime: number;
}

/** Execution error: the ball lands uniformly within this radius of the aimed point. */
export interface ThrowAccuracy {
  /** Error radius on any throw, in yards. */
  baseErrorYds: number;
  /** Throws up to this long carry only the base error, in yards. */
  cleanRangeYds: number;
  /** Extra error radius per yard thrown beyond the clean range. */
  errorPerYd: number;
}

export const QB_VALUE_MODELS = ['series', 'fieldPosition'] as const;
/** `series`: EPA from the next down/distance. `fieldPosition`: EPA as if every snap were 1st & distance (no downs, e.g. run mode). */
export type QbValueModel = (typeof QB_VALUE_MODELS)[number];

export const THROW_STYLES = ['touch', 'bullet'] as const;
/** `touch`: a softer, slower ball that floats over underneath defenders. `bullet`: faster, but wilder and harder to catch. */
export type ThrowStyle = (typeof THROW_STYLES)[number];

export interface ThrowStyleConfig {
  /** Multiplier on ball speed. */
  speedFactor: number;
  /** Multiplier on the miss radius. */
  errorFactor: number;
  /** Added to the receiver's contest score (negative = harder to catch). */
  catchBonus: number;
  /** Taken off the contest score of a defender underneath the throw (between the QB and the target), scaled by how far underneath. */
  overUnderneath: number;
}

export interface QbPolicyConfig {
  /** Registered QbPolicy name. */
  policy: string;
  /** How often the QB re-scores receivers, in ms. */
  decisionCadenceMs: number;
  weights: OpennessWeights;
  /**
   * A throw's value is its expected points added: P(catch) · EPA of the catch
   * + P(incomplete) · EPA of the next down − P(interception) · `turnoverPenalty`,
   * plus this much per unit of openness (a QB likes a man he can see is open).
   */
  opennessValue: number;
  /** Taken off a throw's value per point of spread (standard deviation) in its outcomes: coaches prefer the sure thing. */
  riskAversion: number;
  /** Expected yards after the catch per unit of openness (up to the cap), added to the catch spot when valuing a throw. */
  yacPerOpenYd: number;
  /** The QB's catch estimate is cut by this fraction per second the ball hangs (defenders close in ways he can't see yet). */
  doubtPerFlightS: number;
  /** Reading the field on rhythm: which receivers the QB considers right now (forced or pressured, he considers everyone). */
  reads: {
    /** Off: every receiver, all the time. */
    enabled: boolean;
    /** A route becomes a read this long before the receiver reaches his first break (or his only waypoint), in ms. */
    anticipationMs: number;
    /** A route that keeps going stops being a read once the receiver is this far past his first break, in yards (the QB moves on). */
    windowYds: number;
  };
  /** Openness counts for no more than this either way (being 15 yards open is not 3× better than 5). */
  opennessCap: number;
  /** Points lost on an interception (also a fourth-down incompletion). */
  turnoverPenalty: number;
  /** Minimum throw value (expected points added). */
  throwThreshold: number;
  /** Required margin above the threshold before throwing early. */
  throwMargin: number;
  /** Extra value required at the snap, shrinking linearly to 0 when the pocket timer expires. */
  patience: number;
  valueModel: QbValueModel;
  /** Ball speed in yd/s, used for flight time and target projection. */
  ballSpeed: number;
  epa: EpaTable;
  accuracy: ThrowAccuracy;
  /** Judging a throw, the QB also projects each defender along the way he's running (not only straight at the ball). */
  readsDefenderMotion: boolean;
  /** Fixed-point iterations when solving receiver position vs. ball flight time. */
  projectionIterations: number;
  throwStyles: Record<ThrowStyle, ThrowStyleConfig>;
  /** Style the auto-QB (and any throw that names none) uses. */
  defaultThrowStyle: ThrowStyle;
  /** Time from deciding to throw to the ball leaving his hand, in ms (the auto QB can still be sacked during it). */
  releaseMs: number;
  /** A free (unblocked) rusher closing on the passer. */
  pressure: {
    /** A free rusher this close counts as pressure, in yards: the auto-QB gets rid of it. */
    radiusYds: number;
    /** Throw error is multiplied by this when he throws under pressure. */
    errorFactor: number;
    /** Under pressure the auto-QB throws it away rather than throw a ball worth less than this. */
    throwAwayBelow: number;
  };
}

export const DEFAULT_QB: QbPolicyConfig = {
  policy: 'heuristic',
  decisionCadenceMs: 250,
  weights: { separation: 1, closingSpeed: 0.3, leverage: 0.5, flightTime: 0.4 },
  opennessValue: 0.05,
  opennessCap: 4,
  riskAversion: 0.6,
  yacPerOpenYd: 1,
  doubtPerFlightS: 0.15,
  reads: { enabled: true, anticipationMs: 300, windowYds: 8 },
  turnoverPenalty: 4,
  throwThreshold: -0.4,
  throwMargin: 0.05,
  patience: 0.6,
  valueModel: 'series',
  ballSpeed: 20,
  epa: DEFAULT_EPA_TABLE,
  accuracy: { baseErrorYds: 0.6, cleanRangeYds: 12, errorPerYd: 0.035 },
  readsDefenderMotion: true,
  projectionIterations: 3,
  throwStyles: {
    touch: { speedFactor: 1, errorFactor: 1, catchBonus: 0, overUnderneath: 0.6 },
    bullet: { speedFactor: 1.35, errorFactor: 1.25, catchBonus: -0.2, overUnderneath: 0 },
  },
  defaultThrowStyle: 'touch',
  releaseMs: 250,
  pressure: { radiusYds: 3, errorFactor: 1.6, throwAwayBelow: -1 },
};

/** Miss radius for a throw of `throwYds`: the base error, growing only past the clean range; touch divides it. */
export function throwErrorRadius(throwYds: number, a: ThrowAccuracy, touch = 1): number {
  return (a.baseErrorYds + a.errorPerYd * Math.max(0, throwYds - a.cleanRangeYds)) / touch;
}
