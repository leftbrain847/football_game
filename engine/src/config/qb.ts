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
  /** Openness stops adding value past this (being 15 yards open is not 3× better than 5). */
  opennessCap: number;
  /** Penalty per unit interception probability. */
  turnoverPenalty: number;
  /** Penalty per unit chance the ball lands out of the receiver's reach. */
  incompletionPenalty: number;
  /** Minimum throw value. */
  throwThreshold: number;
  /** Required margin above the threshold before throwing early. */
  throwMargin: number;
  /** Extra value required at the snap, shrinking linearly to 0 when the pocket timer expires. */
  patience: number;
  valueModel: QbValueModel;
  /** Ball speed in yd/s, used for flight time and target projection. */
  ballSpeed: number;
  epa: EpaTable;
  /** Lowest EPA (points added) used in `value = openness · EPA`, so a losing throw never rewards tight coverage. */
  epaFloor: number;
  accuracy: ThrowAccuracy;
  /** Fixed-point iterations when solving receiver position vs. ball flight time. */
  projectionIterations: number;
  throwStyles: Record<ThrowStyle, ThrowStyleConfig>;
  /** Style the auto-QB (and any throw that names none) uses. */
  defaultThrowStyle: ThrowStyle;
  /** Time from deciding to throw to the ball leaving his hand, in ms. */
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
  opennessCap: 4,
  turnoverPenalty: 3,
  incompletionPenalty: 2,
  throwThreshold: 1,
  throwMargin: 0.25,
  patience: 1,
  valueModel: 'series',
  ballSpeed: 20,
  epa: DEFAULT_EPA_TABLE,
  epaFloor: 0,
  accuracy: { baseErrorYds: 0.6, cleanRangeYds: 12, errorPerYd: 0.035 },
  projectionIterations: 3,
  throwStyles: {
    touch: { speedFactor: 1, errorFactor: 1, catchBonus: 0, overUnderneath: 0.6 },
    bullet: { speedFactor: 1.35, errorFactor: 1.25, catchBonus: -0.2, overUnderneath: 0 },
  },
  defaultThrowStyle: 'touch',
  releaseMs: 0,
  pressure: { radiusYds: 3, errorFactor: 1.6, throwAwayBelow: -1 },
};

/** Miss radius for a throw of `throwYds`: the base error, growing only past the clean range; touch divides it. */
export function throwErrorRadius(throwYds: number, a: ThrowAccuracy, touch = 1): number {
  return (a.baseErrorYds + a.errorPerYd * Math.max(0, throwYds - a.cleanRangeYds)) / touch;
}
