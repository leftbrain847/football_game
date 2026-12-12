import type { FlightConfig } from './flight';
import { DEFAULT_EPA_TABLE, type EpaTable } from './epa';
import type { LearnPrior } from './learning';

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
  /**
   * Throwing on the move (a boot, a rollout, a scramble): the error radius grows by `perYdPerS` for every yd/s the
   * passer is moving at release, and by `acrossBodyPerYdPerS` more when he throws back against the way he's running
   * (scaled by how far back). Set in the pocket, he's at his best.
   */
  onTheMove: { perYdPerS: number; acrossBodyPerYdPerS: number };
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

/**
 * Wind on a thrown ball (the sandbox's physics; absent, the standard: no wind and no extra roll). The ball is pushed
 * `pushShare` of the wind's speed for its time in the air, toward `towardDeg` (0 = downfield with the offense, 90 = to
 * its right, 180 = into its face), and gusts make each throw's push vary by up to ±`gustShare` (seeded).
 */
export interface WindConfig {
  speedYdsPerS: number;
  towardDeg: number;
  gustShare: number;
  pushShare: number;
  /** On kicks (punts, field goals, extra points): absent, `DEFAULT_WIND_KICK`. */
  kick?: WindKickConfig;
}

/**
 * Wind on a kick, from the kicking team's end (0° = with it): a tailwind carries the ball `carryPerYdS` yards further
 * per yd/s along the kick (a headwind takes them off), and a crosswind widens a field goal's miss spread by
 * `missPerYdS` of itself per yd/s across.
 */
export interface WindKickConfig {
  carryPerYdS: number;
  missPerYdS: number;
}

export const DEFAULT_WIND_KICK: WindKickConfig = { carryPerYdS: 1.2, missPerYdS: 0.04 };

export interface QbPolicyConfig {
  /** Registered QbPolicy name. */
  policy: string;
  wind?: WindConfig;
  /** Ball-flight physics (`config/flight.ts`): absent, the calibrated flight. */
  flight?: FlightConfig;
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
  /**
   * The window he wants: every defender's margin to the catch point is cut
   * by `padYds` plus `padYdsPerS` per second the ball is in the air (release
   * included), so a deep ball needs a man well clear, a quick throw a step.
   */
  window: { padYds: number; padYdsPerS: number };
  /** Reading the field on rhythm: which receivers the QB considers right now (forced or pressured, he considers everyone). */
  reads: {
    /** Off: every receiver, all the time. */
    enabled: boolean;
    /** A route becomes a read this long before the receiver reaches his first break (or his only waypoint), in ms. */
    anticipationMs: number;
    /** A route that keeps going stops being a read once the receiver is this far past his first break, in yards (the QB moves on). */
    windowYds: number;
    /** A straight vertical (one waypoint, no break) is a read from this far past the LOS until `windowYds` further, in yards. */
    verticalOpenYds: number;
    /**
     * The progression: the QB reads one receiver at a time, in the play's
     * order (`PassPlayDef.reads`, else the order the routes come open, backs
     * last), and only throws to the one he's on. He moves on after `dwellMs`
     * on a read whose window is open, or `maxWaitMs` on one that never opens.
     * Past the last read he takes anyone open. Off: every read at once.
     */
    progression: {
      enabled: boolean;
      dwellMs: number;
      maxWaitMs: number;
      /** He throws to the read he's on when he rates it at least this likely to be caught… */
      minCatch: number;
      /** …no more than this likely to be picked off… */
      maxIntercept: number;
      /** …and worth at least this (the throw's value, as for `throwThreshold`). */
      minValue: number;
      /** A shot: a throw worth at least `shotValue` he takes when it's at least `shotMinCatch` likely (a man running free deep). */
      shotValue: number;
      shotMinCatch: number;
      /** Past his last read he only throws to a route still in its read window, or to a man no further than this past the LOS (a checkdown), in yards. */
      lateMaxAirYds: number;
    };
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
  /** Judging how fast a defender gets to the ball, the QB counts the speed he's already carrying toward it (off: every defender breaks from a standstill where he is). */
  readsBreakMomentum: boolean;
  /** Fixed-point iterations when solving receiver position vs. ball flight time. */
  projectionIterations: number;
  throwStyles: Record<ThrowStyle, ThrowStyleConfig>;
  /** Style the auto-QB (and any throw that names none) uses. */
  defaultThrowStyle: ThrowStyle;
  /**
   * The auto QB's throw style is a choice (decisions `styleShort` / `styleDeep`, config/learning.ts, split at
   * `deepAirYds` in the air): log-weights `modelWeight` for `defaultThrowStyle` (the model's call), `otherPrior` for the
   * other style, plus `leanPerEpa` per point of each option's shrunk EPA edge in his record (`priorTries`), held to
   * ±`maxShift`; a seeded roll picks, once a throw. A bullet is re-aimed for its own flight. The other style a little
   * with no record is what lets a record learn whether it pays. `enabled: false`: every throw `defaultThrowStyle`, no roll.
   */
  style: LearnPrior & { deepAirYds: number; modelWeight: number; otherPrior: number; leanPerEpa: number; maxShift: number };
  /** The auto QB's throwaway takes his throwing motion too (`releaseMs`), so he can be sacked getting rid of it. */
  throwAwayWindup: boolean;
  /** Time from deciding to throw to the ball leaving his hand, in ms (the auto QB can still be sacked during it). */
  releaseMs: number;
  /**
   * Scrambles: when he'd throw it away, run out of time, or (past his last read) still be holding `afterMs` after the snap, the auto QB tucks it and runs if
   * nobody unblocked is within `clearYds` of him (blocked: `clearBlockedYds`) and some escape lane (`angles`, degrees off straight upfield) has a
   * spot `aheadYds` out that he reaches from a standing start `marginS` before any unblocked defender could, and a
   * seeded roll
   * passes `chance` × his speed and elusiveness factors (`perSpeed`, `perElusiveness` per rating delta). Once he
   * runs he's a carrier: no more throws, tackles not sacks.
   *
   * `learn`: his own record (`PlaySetup.tendencies`, decision `scramble`: stay or scramble, config/learning.ts) moves
   * the roll. Each option's EPA a play is shrunk toward his average (`priorTries`, sim/learning.ts `shrunkEpaEdges`);
   * the chance's logit moves `perEpa` per point his scrambles have gained over his stays, held to ±`maxShift`. No
   * record: the chance alone (and the same single roll).
   */
  scramble: { enabled: boolean; afterMs: number; angles: number[]; aheadYds: number; clearYds: number; clearBlockedYds: number; marginS: number; chance: number; perSpeed: number; perElusiveness: number; learn: LearnPrior & { perEpa: number; maxShift: number } };
  /**
   * A person moving his QB in the pocket (the `qbMove` input, sim/pocket.ts; the engine's own QB never sends it, so off
   * it nothing changes). While he holds the ball on a pass the stick moves him at up to `speedShare` of his top speed
   * within `boxYds` of the ball's spot across the field (step up, slide, drift) and `rolloutSpeedShare` outside it (a
   * rollout); he can throw at any moment. A throw on the move already misses wider (`accuracy.onTheMove`); it also
   * comes out slower: ball speed × (1 − speed × (`throwSpeed.perYdPerS` + `acrossBodyPerYdPerS` × how far back against
   * his run the throw goes)), never under `minShare`. He becomes a runner (tuck, no more throws) once he crosses the line.
   */
  pocket: { enabled: boolean; speedShare: number; rolloutSpeedShare: number; boxYds: number; aheadYds: number; throwSpeed: { perYdPerS: number; acrossBodyPerYdPerS: number; minShare: number } };
  /**
   * A person's own ball speed (the optional `speedYdsPerS` on the `throw` / `throwAt` inputs, sim/throwBall.ts
   * `inputBallSpeed`; the engine's own QB never sends one, so off it nothing changes). The asked speed, in yd/s, is held
   * to his arm's top speed, `ballSpeed` × his arm (throw power) × `topFactor`, and to at least `minYdsPerS` (the arm's
   * top wins if it's lower); it then replaces `ballSpeed` × arm × the style's `speedFactor` for that throw: its flight
   * time, its arc (from the flight time), the aim that leads the receiver, and the wind's push. On the move it still
   * comes out slower (`pocket.throwSpeed`). The style still sets the miss and the catch (`throwStyles`). His range
   * follows it: the arm's longest throw at his top (`FLIGHT_STANDARD.rangeYds` × arm, over the gravity) × (speed/top)^
   * `rangePower` (sim/flight.ts `speedRangeYds`), so a soft ball comes down short (and lands when it gets there). Not
   * a finite number above 0 = none. The engine's own throws time the wind on bare `ballSpeed`; a person's speed uses
   * his own, so a person throwing at the style's own speed drifts a little differently in the wind.
   */
  inputSpeed: { minYdsPerS: number; topFactor: number; rangePower: number };
  /** A free (unblocked) rusher closing on the passer. */
  pressure: {
    /** A free rusher this close counts as pressure, in yards: the auto-QB gets rid of it once he feels it. */
    radiusYds: number;
    /** A rusher still locked in a block counts once he's been driven this close (the pocket caving in), in yards. */
    engagedRadiusYds: number;
    /** Chance per tick he feels a rusher inside that radius (seeded; multiplied by his awareness factor). 1 = always at once. */
    feelPerTick: number;
    /** Throw error is multiplied by this when he throws under pressure. */
    errorFactor: number;
    /** Under pressure the auto-QB throws it away rather than throw a ball worth less than this… */
    throwAwayBelow: number;
    /** …or less likely than this to be caught. */
    minCatch: number;
    /**
     * In the pocket (within `tackleBoxYds` of the ball's spot across the
     * field) with nobody to throw to, he tries to buy time for `holdMs` after
     * he first feels pressure before he throws it away, and may take the
     * sack. Outside it he throws it away at once. `null` = never holds.
     */
    tackleBoxYds: number | null;
    holdMs: number;
    /**
     * That moment is a choice (decision `throwaway`, config/learning.ts): throw it away, hold on, or force it to his
     * best option anyway. Log-weights: the call above (hold in the pocket for `holdMs`, else throw it away) gets
     * `modelWeight`, forcing it `forcePrior`, the other 0; his own record adds `leanPerEpa` per point of each option's
     * shrunk EPA edge (`priorTries`), held to ±`maxShift`; a seeded roll picks. Forcing it a little with no record is
     * what lets a record learn whether it pays.
     */
    choice: LearnPrior & { modelWeight: number; forcePrior: number; leanPerEpa: number; maxShift: number };
  };
}

export const DEFAULT_QB: QbPolicyConfig = {
  policy: 'heuristic',
  decisionCadenceMs: 250,
  weights: { separation: 1, closingSpeed: 0.3, leverage: 0.5, flightTime: 0.4 },
  opennessValue: 0.05,
  opennessCap: 4,
  riskAversion: 0.3,
  yacPerOpenYd: 1,
  doubtPerFlightS: 0.15,
  // padYds 1.25 (was 1) with ballSpeed 22: see ballSpeed.
  window: { padYds: 1.25, padYdsPerS: 1 },
  // minValue -0.1 (was -0.2): once deep lanes kept the safeties over the verticals, the QB dumped it off for nothing
  // (66.9% completions, 1.9 sacks a game); holding out for a throw worth something brings back 66% and 2.2.
  // shotMinCatch 0.45: at 0.35 the QB took deep shots that came down about 1 in 3 with 1 in 10 picked (the boot's post).
  reads: { enabled: true, anticipationMs: 300, windowYds: 8, verticalOpenYds: 12, progression: { enabled: true, dwellMs: 500, maxWaitMs: 900, minCatch: 0.5, maxIntercept: 0.03, minValue: -0.1, shotValue: 0.5, shotMinCatch: 0.45, lateMaxAirYds: 10 } },
  turnoverPenalty: 4,
  throwThreshold: -0.4,
  throwMargin: 0.05,
  patience: 0.6,
  valueModel: 'series',
  // 22 (was 20), with window.padYds 1.25 (was 1) and line.shed.growthPerS2 0.03: once zones matched crossers and
  // defenders could plant and drive, a 20 yd/s ball let them close on every window (realism batch: 5.4 YPA, 56%
  // completion). A quicker ball with a QB a little pickier about his windows puts it back (200 games: 22.0 points,
  // 64.6%, 7.0 YPA, 2.2 sacks; test/realism). A pickier QB (pad 1.75) also flattened what receiver ratings are worth
  // (engine/test/boxScore 'ratings still matter').
  ballSpeed: 22,
  epa: DEFAULT_EPA_TABLE,
  // On the move: about 1.3x the miss at a 5 yd/s rollout, 1.6x thrown back across his body (without it the boot was
  // the book's best play by far: realism harness, test/realism).
  accuracy: { baseErrorYds: 1.1, cleanRangeYds: 12, errorPerYd: 0.09, onTheMove: { perYdPerS: 0.06, acrossBodyPerYdPerS: 0.06 } },
  readsDefenderMotion: true,
  readsBreakMomentum: true,
  projectionIterations: 3,
  throwStyles: {
    touch: { speedFactor: 1, errorFactor: 1, catchBonus: 0, overUnderneath: 0.6 },
    bullet: { speedFactor: 1.35, errorFactor: 1.25, catchBonus: -0.2, overUnderneath: 0 },
  },
  defaultThrowStyle: 'touch',
  // 3 vs 0: with no record 95% touch (as every throw was), 5% bullet to learn from.
  style: { enabled: true, priorTries: 12, deepAirYds: 15, modelWeight: 3, otherPrior: 0, leanPerEpa: 4, maxShift: 2.5 },
  releaseMs: 250,
  throwAwayWindup: true,
  scramble: { enabled: true, afterMs: 4500, angles: [0, -35, 35, -70, 70], aheadYds: 4, clearYds: 3, clearBlockedYds: 1.8, marginS: 0.2, chance: 0.5, perSpeed: 0.6, perElusiveness: 0.4, learn: { enabled: true, priorTries: 12, perEpa: 4, maxShift: 2.5 } },
  // About a jog in the pocket, three quarters of a sprint on a rollout; a throw at 6 yd/s comes out ~12% slower, ~30% thrown back across him.
  pocket: { enabled: true, speedShare: 0.5, rolloutSpeedShare: 0.8, boxYds: 4, aheadYds: 10, throwSpeed: { perYdPerS: 0.02, acrossBodyPerYdPerS: 0.03, minShare: 0.6 } },
  // The arm's top is his bullet (`throwStyles.bullet.speedFactor` 1.35): about 29.7 yd/s (61 mph) for an average arm.
  // The floor, 12 yd/s (about 25 mph), is a soft lob; anything slower would hang for seconds on a short throw.
  // rangePower 2: range as v²/g. A 12 yd/s lob goes about 12 yd for an average arm (a real 25 mph ball at 45°: ~13 yd).
  inputSpeed: { minYdsPerS: 12, topFactor: 1.35, rangePower: 2 },
  pressure: {
    radiusYds: 4.5, engagedRadiusYds: 2.5, feelPerTick: 0.7, errorFactor: 1.6, throwAwayBelow: -1, minCatch: 0.3, tackleBoxYds: 4, holdMs: 100,
    choice: { enabled: true, priorTries: 12, modelWeight: 3, forcePrior: 0.5, leanPerEpa: 4, maxShift: 2.5 },
  },
};

/** Miss radius for a throw of `throwYds`: the base error, growing only past the clean range; touch divides it. */
export function throwErrorRadius(throwYds: number, a: ThrowAccuracy, touch = 1): number {
  return (a.baseErrorYds + a.errorPerYd * Math.max(0, throwYds - a.cleanRangeYds)) / touch;
}
