/**
 * Position fit: every tunable of the fit model, each with its documented default.
 *
 * The model, in three steps (fit.ts):
 *   1. Body: his height and weight against the position's ideal (`body`). Inside the tolerance band nothing changes;
 *      past it each inch or 10 lb moves named ratings (a 6'7" back loses agility; a heavy back gains strength).
 *   2. Technique: at a new position his physical tools carry over as they are; only its technique ratings
 *      (`learnable`) are new to him. Once learned, each sits at the position's average starter plus a share of his
 *      technique edge at his own position (`familiarity.carry`), or at his own rating if that is higher. Until then
 *      it lags by `penaltyOf(key) × (1 − familiarity)` (never below his own rating). Familiarity (0–1) is 1 at his
 *      natural position; elsewhere it starts at `familiarity.start[from][to]` (close positions start higher) and
 *      grows with snaps there (`familiarity.repsToLearn`).
 *   3. Overall at the position: the weighted mean (`weights`) of his effective ratings and of a few named composites
 *      (`composites`: trucking, vision, pass pro …), each a weighted mean of effective ratings, put on the position's
 *      scale (`overall`): a league-average starter there is 75, each weighted point above him one more.
 *
 * Everything the engine sees is the effective ratings (step 1 and 2), mapped by `toEngineRatings`; composites and the
 * overall are for screens, sorting and auto-fill only.
 */
import type { RatingKey } from '../../../engine/src';
import { POSITION_SPECS, POSITIONS, type Position } from '../positions';

export type BodyKey = 'heightIn' | 'weightLb';
type Effects = Partial<Record<RatingKey, number>>;

/** One measurable at one position: no effect within `ideal ± tolerance`; past it, `over`/`under` per `unit`. */
export interface BodyRule {
  ideal: number;
  tolerance: number;
  /** Rating points per `unit` past the top of the band. */
  over: Effects;
  /** Rating points per `unit` past the bottom of the band (signed as written: −2 = loses 2). */
  under: Effects;
}

export interface PositionBody {
  heightIn: BodyRule;
  weightLb: BodyRule;
}

export interface BodyConfig {
  /** Inches per height step (1). */
  heightUnit: number;
  /** Pounds per weight step (10). */
  weightUnit: number;
  /** Largest body change to one rating, either way (25). */
  maxAdjust: number;
  perPosition: Record<Position, PositionBody>;
}

export interface FamiliarityConfig {
  /** Familiarity at a position he has never played, by natural position (missing pairs: `defaultStart`). */
  start: Partial<Record<Position, Partial<Record<Position, number>>>>;
  /** Familiarity with an unrelated position (0). */
  defaultStart: number;
  /** Snaps at a position to learn it fully (600, about a starting back's season). Learning is fastest early. */
  repsToLearn: number;
  /** Points a technique rating lags what he'd learn to, at familiarity 0 (24); scaled by `1 − familiarity`. */
  penalty: number;
  /** Per-rating lag where it differs from `penalty`: the skills that take longest (vision, ball security, routes). */
  penaltyBy: Partial<Record<RatingKey, number>>;
  /** Share of his technique edge at his own position (mean of its technique ratings minus its average starter's)
   *  that he takes to a new position's technique once learned (0.5): a polished DE learns RB technique better. */
  carry: number;
  /** Largest carried edge, either way (8). */
  maxCarry: number;
  /** Technique that is talent, not teachable: a newcomer keeps his own rating (throwing, kicking accuracy). */
  noTransfer: readonly RatingKey[];
}

/** A named mix of ratings shown as one number (e.g. trucking = strength, acceleration, ball security). */
export interface CompositeSpec {
  label: string;
  ratings: Effects;
}

/** Growth of technique with reps (the development hook the season sim applies). */
export interface GrowthConfig {
  /** Points per 100 snaps a learnable rating grows while below the position's baseline, at work ethic 50 (0.6). */
  per100Snaps: number;
  /** Work ethic 100 multiplies growth by `1 + workEthic`, 0 by `1 − workEthic` (0.5). */
  workEthic: number;
}

export interface ExplainConfig {
  /** Strengths listed in the one-line why (3). */
  strengths: number;
  /** Weaknesses listed (2). */
  weaknesses: number;
  /** A component counts as a strength or weakness only this far from the position's average starter (3). */
  minGap: number;
}

/** The overall's scale: relative to the position, so a 78 RB and a 78 CB are equally good at their jobs. */
export interface OverallScale {
  /** The overall of a league-average starter at any position (75). */
  average: number;
  /** Overall points per point of weighted rating above that starter (1). */
  spread: number;
  /** Highest overall (99). */
  max: number;
}

export interface FitConfig {
  overall: OverallScale;
  body: BodyConfig;
  familiarity: FamiliarityConfig;
  /** Technique ratings per position: the ones that suffer when he's new there and grow with reps. */
  learnable: Record<Position, readonly RatingKey[]>;
  composites: Record<CompositeId, CompositeSpec>;
  /** Overall at a position: weights of ratings and composites. */
  weights: Record<Position, Partial<Record<FitKey, number>>>;
  growth: GrowthConfig;
  explain: ExplainConfig;
}

export const COMPOSITES = {
  burst: { label: 'burst', ratings: { acceleration: 0.6, speed: 0.4 } },
  trucking: { label: 'trucking', ratings: { strength: 0.7, acceleration: 0.15, ballSecurity: 0.15 } },
  vision: { label: 'vision', ratings: { awareness: 0.7, agility: 0.3 } },
  separation: { label: 'separation', ratings: { routeRunning: 0.5, agility: 0.25, acceleration: 0.25 } },
  passPro: { label: 'pass pro', ratings: { passBlock: 0.65, strength: 0.35 } },
  drive: { label: 'run push', ratings: { runBlock: 0.65, strength: 0.35 } },
  pocket: { label: 'pocket presence', ratings: { awareness: 0.6, elusiveness: 0.2, ballSecurity: 0.2 } },
  rush: { label: 'rush', ratings: { passRush: 0.6, acceleration: 0.2, strength: 0.2 } },
  runStop: { label: 'run stop', ratings: { blockShedding: 0.5, tackling: 0.3, strength: 0.2 } },
  ballSkills: { label: 'ball skills', ratings: { coverage: 0.6, hands: 0.4 } },
  range: { label: 'range', ratings: { speed: 0.5, awareness: 0.5 } },
} as const satisfies Record<string, CompositeSpec>;
export type CompositeId = keyof typeof COMPOSITES;
export type FitKey = RatingKey | CompositeId;

/** Human words for every rating (screens and the why line). */
export const RATING_LABELS: Record<RatingKey, string> = {
  speed: 'speed', acceleration: 'acceleration', agility: 'agility', strength: 'strength', passBlock: 'pass block',
  runBlock: 'run block', passRush: 'pass rush', blockShedding: 'block shedding', tackling: 'tackling', hands: 'hands',
  routeRunning: 'route running', coverage: 'coverage', awareness: 'awareness', throwPower: 'throw power',
  throwAccuracy: 'accuracy', ballSecurity: 'ball security', elusiveness: 'elusiveness', kickPower: 'kick power',
  kickAccuracy: 'kick accuracy', jumping: 'jumping',
};

/** Band = the position's body mean ± `bandSd` standard deviations (1.5). */
const bandSd = 1.5;
const rule = (pos: Position, key: BodyKey, over: Effects, under: Effects): BodyRule => {
  const s = POSITION_SPECS[pos][key];
  return { ideal: s.mean, tolerance: Math.round(s.sd * bandSd * 10) / 10, over, under };
};
const body = (pos: Position, h: [Effects, Effects], w: [Effects, Effects]): PositionBody => ({
  heightIn: rule(pos, 'heightIn', h[0], h[1]),
  weightLb: rule(pos, 'weightLb', w[0], w[1]),
});

/**
 * Per position: [per inch over, per inch under], [per 10 lb over, per 10 lb under]. The reasoning, briefly:
 * tall backs run high (agility, elusiveness, ball security); heavy backs truck (strength) but cut slower;
 * tall receivers win at the catch point; short corners lose it; light linemen get pushed; heavy edge players slow.
 */
export const DEFAULT_BODY: BodyConfig = {
  heightUnit: 1,
  weightUnit: 10,
  maxAdjust: 25,
  perPosition: {
    QB: body('QB', [{ agility: -0.5 }, { throwAccuracy: -1.5, awareness: -1 }], [{ strength: 1.5, speed: -1, agility: -1 }, { strength: -1.5, ballSecurity: -1 }]),
    RB: body('RB', [{ agility: -2.5, elusiveness: -2, ballSecurity: -1 }, { strength: -1, passBlock: -2 }],
      [{ strength: 3, elusiveness: -2, agility: -2, acceleration: -1.5 }, { strength: -3, ballSecurity: -1.5, passBlock: -2 }]),
    WR: body('WR', [{ hands: 1, agility: -1.5, routeRunning: -1 }, { hands: -1.5 }], [{ strength: 2, speed: -1.5, acceleration: -1 }, { strength: -2 }]),
    TE: body('TE', [{ agility: -1 }, { hands: -1, runBlock: -1.5 }],
      [{ runBlock: 1.5, passBlock: 1.5, speed: -2 }, { runBlock: -3, passBlock: -3, strength: -2 }]),
    OT: body('OT', [{ agility: -1 }, { passBlock: -3 }],
      [{ agility: -2, speed: -1.5, acceleration: -1.5 }, { strength: -3, passBlock: -2, runBlock: -3 }]),
    OG: body('OG', [{ runBlock: -1.5 }, { passBlock: -1 }],
      [{ agility: -2, acceleration: -1.5 }, { strength: -3, runBlock: -3, passBlock: -2 }]),
    C: body('C', [{ runBlock: -1.5 }, { passBlock: -1 }],
      [{ agility: -2, acceleration: -1.5 }, { strength: -3, runBlock: -3, passBlock: -2 }]),
    DE: body('DE', [{}, { passRush: -1.5 }],
      [{ strength: 2, blockShedding: 1.5, speed: -2, acceleration: -2, passRush: -1 }, { strength: -3, blockShedding: -3, tackling: -1 }]),
    DT: body('DT', [{ blockShedding: -1.5 }, {}],
      [{ speed: -2, acceleration: -2, agility: -1.5 }, { strength: -3, blockShedding: -3 }]),
    LB: body('LB', [{}, { coverage: -0.5 }],
      [{ blockShedding: 1.5, speed: -1.5, agility: -1.5, coverage: -2 }, { blockShedding: -3, tackling: -2, strength: -2 }]),
    CB: body('CB', [{ agility: -1.5 }, { coverage: -2 }],
      [{ tackling: 1, speed: -2, agility: -2, acceleration: -1.5 }, { tackling: -2, strength: -2 }]),
    S: body('S', [{}, { coverage: -1.5 }], [{ tackling: 1.5, speed: -1.5, coverage: -1.5 }, { tackling: -2.5 }]),
    K: body('K', [{}, {}], [{}, {}]),
    P: body('P', [{}, { kickPower: -1 }], [{}, {}]),
  },
};

/** Starting familiarity between related positions (read from → to; the reverse pair is the same unless listed). */
const PAIRS: readonly [Position, Position, number][] = [
  ['OT', 'OG', 0.8], ['OG', 'C', 0.75], ['OT', 'C', 0.55], ['DE', 'DT', 0.7], ['DE', 'LB', 0.5], ['LB', 'S', 0.45],
  ['CB', 'S', 0.65], ['WR', 'RB', 0.3], ['WR', 'TE', 0.4], ['RB', 'TE', 0.35], ['TE', 'OT', 0.3], ['TE', 'OG', 0.2],
  ['WR', 'CB', 0.25], ['RB', 'CB', 0.2], ['RB', 'LB', 0.2], ['LB', 'TE', 0.2], ['DE', 'TE', 0.2], ['DT', 'OG', 0.2],
  ['QB', 'WR', 0.2], ['QB', 'RB', 0.15], ['K', 'P', 0.6], ['S', 'WR', 0.15],
];
function startTable(): FamiliarityConfig['start'] {
  const out: FamiliarityConfig['start'] = {};
  for (const p of POSITIONS) out[p] = {};
  for (const [a, b, v] of PAIRS) { out[a]![b] = v; out[b]![a] = v; }
  return out;
}

export const DEFAULT_FAMILIARITY: FamiliarityConfig = {
  start: startTable(),
  defaultStart: 0,
  repsToLearn: 600,
  penalty: 24,
  penaltyBy: {
    elusiveness: 30, ballSecurity: 30, routeRunning: 30, coverage: 28, awareness: 24,
    passRush: 22, blockShedding: 22, passBlock: 20, runBlock: 20, hands: 20, tackling: 18,
  },
  carry: 0.5,
  maxCarry: 8,
  noTransfer: ['throwAccuracy', 'kickAccuracy'],
};

/** Technique per position: what a newcomer has to learn there. Physical ratings (speed, strength …) never are. */
export const DEFAULT_LEARNABLE: Record<Position, readonly RatingKey[]> = {
  QB: ['throwAccuracy', 'awareness', 'ballSecurity'],
  RB: ['elusiveness', 'ballSecurity', 'awareness', 'hands', 'passBlock'],
  WR: ['routeRunning', 'hands', 'awareness'],
  TE: ['routeRunning', 'runBlock', 'passBlock', 'hands'],
  OT: ['passBlock', 'runBlock', 'awareness'],
  OG: ['runBlock', 'passBlock', 'awareness'],
  C: ['runBlock', 'passBlock', 'awareness'],
  DE: ['passRush', 'blockShedding', 'tackling'],
  DT: ['blockShedding', 'passRush', 'tackling'],
  LB: ['tackling', 'coverage', 'awareness', 'blockShedding'],
  CB: ['coverage', 'awareness', 'tackling'],
  S: ['coverage', 'tackling', 'awareness'],
  K: ['kickAccuracy'],
  P: ['kickAccuracy'],
};

/** Overall at each position: what wins there. A weighted mean, so only the ratios matter. */
export const DEFAULT_FIT_WEIGHTS: Record<Position, Partial<Record<FitKey, number>>> = {
  QB: { throwAccuracy: 4, throwPower: 2, pocket: 2, awareness: 1.5, elusiveness: 0.5, speed: 0.5 },
  RB: { burst: 2, speed: 1, elusiveness: 2, trucking: 1.5, vision: 1.5, ballSecurity: 1.5, agility: 1, hands: 0.75, passBlock: 0.5 },
  WR: { speed: 2, separation: 2.5, hands: 2.5, routeRunning: 1, elusiveness: 0.75, burst: 0.75, awareness: 0.5 },
  TE: { hands: 2, separation: 1, drive: 1.5, passPro: 1, speed: 1, trucking: 0.5, awareness: 0.5 },
  OT: { passPro: 3, drive: 2, agility: 1, awareness: 1 },
  OG: { drive: 3, passPro: 2, awareness: 1 },
  C: { drive: 2.5, passPro: 2.5, awareness: 2 },
  DE: { rush: 3, runStop: 2, burst: 1, awareness: 0.5 },
  DT: { runStop: 3, rush: 2, strength: 1, awareness: 0.5 },
  LB: { tackling: 2, awareness: 2, runStop: 1.5, coverage: 1.5, range: 1, passRush: 0.5 },
  CB: { coverage: 3, speed: 2, burst: 1, agility: 1, ballSkills: 1, awareness: 1, tackling: 0.5 },
  S: { coverage: 2, range: 2, tackling: 2, ballSkills: 1, awareness: 1 },
  K: { kickAccuracy: 1.5, kickPower: 1 },
  P: { kickPower: 1.5, kickAccuracy: 1 },
};

export const DEFAULT_FIT_CONFIG: FitConfig = {
  overall: { average: 75, spread: 1, max: 99 },
  body: DEFAULT_BODY,
  familiarity: DEFAULT_FAMILIARITY,
  learnable: DEFAULT_LEARNABLE,
  composites: COMPOSITES,
  weights: DEFAULT_FIT_WEIGHTS,
  growth: { per100Snaps: 0.6, workEthic: 0.5 },
  explain: { strengths: 3, weaknesses: 2, minGap: 3 },
};
