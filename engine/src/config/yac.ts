export const CARRIER_CONTROLS = ['auto', 'player'] as const;
export type CarrierControl = (typeof CARRIER_CONTROLS)[number];

/** After the catch: the carrier runs, teammates block, defenders tackle. */
export interface YacConfig {
  /** Off = a catch ends the play where it is caught. */
  enabled: boolean;
  /** Registered after-catch offense policy (carrier + blockers). */
  policy: string;
  carrier: {
    /** Defenders within this many yards push the carrier's path away. */
    avoidRadiusYds: number;
    /** Strength of that push relative to running straight upfield (1). */
    avoidWeight: number;
    /** Keep this far off the sideline, in yards. */
    sidelineBufferYds: number;
    /** Defenders more than this far behind the carrier are ignored, in yards. */
    ignoreBehindYds: number;
    /** How much a defender's push acts along the field (0 = only sideways) relative to across it. */
    avoidAlongWeight: number;
    /** The carrier always keeps at least this much upfield in his heading (0–1). */
    minUpfield: number;
    /** How far ahead the carrier aims each tick, in yards. */
    lookaheadYds: number;
    /** `auto`: the carrier finds his own way. `player`: the person steers (steer input). */
    control: CarrierControl;
    /** A person-steered carrier turns this many times faster than his route running. */
    steeredTurnFactor: number;
    /** Top speed with the ball, as a fraction of his speed running routes. */
    speedFactor: number;
  };
  block: {
    /** A blocker engages a defender within (both radii + this), in yards. */
    engageMarginYds: number;
    /** How long an engagement lasts, in ms. */
    durationMs: number;
    /** A defender can't be re-engaged for this long after shedding a block, in ms. */
    cooldownMs: number;
    /** Engaged defender's speed multiplier. */
    defenderSlow: number;
    /** Engaged blocker's speed multiplier. */
    blockerSlow: number;
    /** Blockers aim this far in front of their defender, toward the carrier, in yards. */
    leadYds: number;
    /** Choosing a man: extra cost per yard a defender is behind the carrier (blockers look downfield first). */
    behindCostPerYd: number;
    /** A blocker with nobody to pick up runs this far ahead of the man with the ball, in yards. */
    escortAheadYds: number;
    /** Spare blockers fan out this far apart across the field, in yards. */
    escortSpreadYds: number;
  };
  tackle: {
    /** A free defender within (both radii + this) of the carrier can tackle, in yards; 0 = the circles must touch. */
    marginYds: number;
    /** Chance per tick of contact that the tackle holds. */
    chancePerTick: number;
    /** A missed tackle leaves the defender unable to tackle (and slowed) this long, in ms. */
    missStunMs: number;
    /** A stunned defender's speed multiplier. */
    stunSlow: number;
  };
  /** Tossing it to a teammate after the catch. */
  lateral: {
    enabled: boolean;
    /** Toss speed, in yd/s. */
    speedYdsPerS: number;
    /** The target's catch reach is multiplied by this (laterals are meant to be caught, even wild ones). */
    catchRadiusScale: number;
    /** Added to the target's contest score against defenders. */
    catchBonus: number;
    /** How far a teammate may be ahead of the carrier and still take a lateral (it's thrown level with the carrier), in yards. */
    forwardToleranceYds: number;
  };
  /** The whistle blows this long after the catch, in ms. Set it long to play on until a tackle. */
  maxMs: number;
  /** Forward progress: the whistle blows when the carrier hasn't gained ground for this long, in ms (0 = off). */
  stallMs: number;
  /** Touching the sideline ends the play. Off: the sidelines are walls everyone bounces off (`sim.boundaryRestitution`). */
  sidelineEndsPlay: boolean;
}

export const DEFAULT_YAC: YacConfig = {
  enabled: true,
  policy: 'heuristic',
  carrier: { avoidRadiusYds: 7, avoidWeight: 1.6, ignoreBehindYds: 1, avoidAlongWeight: 0.25, minUpfield: 0.2, sidelineBufferYds: 3, lookaheadYds: 6, control: 'auto', steeredTurnFactor: 2.5, speedFactor: 0.95 },
  block: { engageMarginYds: 0.4, durationMs: 600, cooldownMs: 700, defenderSlow: 0.5, blockerSlow: 0.35, leadYds: 1.2, behindCostPerYd: 4, escortAheadYds: 4, escortSpreadYds: 3 },
  tackle: { marginYds: 0, chancePerTick: 0.7, missStunMs: 350, stunSlow: 0.4 },
  lateral: { enabled: true, speedYdsPerS: 22, catchRadiusScale: 1, catchBonus: 1, forwardToleranceYds: 0.5 },
  maxMs: 2500,
  stallMs: 0,
  sidelineEndsPlay: true,
};
