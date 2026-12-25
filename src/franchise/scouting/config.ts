/**
 * Scouting settings: every tunable for prospects, schools, scouts, methods and the knowledge model, each with its
 * documented default. Nothing in src/franchise/scouting hard-codes a number that belongs here.
 */
import type { RatingKey } from '../../../engine/src';
import type { PersonalityKey } from '../config';
import type { Position } from '../positions';
import type { Region } from '../../teams/names';

// ---------------------------------------------------------------- facets: what a scout can learn about

/** What knowledge is kept on: every rating, the ceiling, each personality key, and injury risk. */
export type FacetKey = RatingKey | 'potential' | PersonalityKey | 'injuryRisk';

/** Facets fall in categories; each method sees some categories well, others badly, some not at all. */
export type Category = 'physical' | 'skill' | 'mental' | 'ceiling' | 'character' | 'medical';
export const CATEGORIES: readonly Category[] = ['physical', 'skill', 'mental', 'ceiling', 'character', 'medical'];

export const PHYSICAL_KEYS: readonly RatingKey[] = ['speed', 'acceleration', 'agility', 'strength'];

/** The category of a facet. */
export function categoryOf(f: FacetKey): Category {
  if ((PHYSICAL_KEYS as readonly string[]).includes(f)) return 'physical';
  if (f === 'awareness') return 'mental';
  if (f === 'potential') return 'ceiling';
  if (f === 'injuryRisk') return 'medical';
  if (f === 'workEthic' || f === 'composure' || f === 'leadership' || f === 'loyalty' || f === 'ambition') return 'character';
  return 'skill';
}

/** How a facet is named on scouting screens (football IQ reads better than awareness here). */
export const FACET_LABELS: Record<FacetKey, string> = {
  speed: 'Speed', acceleration: 'Burst', agility: 'Agility', strength: 'Strength', passBlock: 'Pass block', runBlock: 'Run block',
  passRush: 'Pass rush', blockShedding: 'Block shedding', tackling: 'Tackling', hands: 'Hands', routeRunning: 'Route running',
  throwPower: 'Arm strength', throwAccuracy: 'Accuracy', coverage: 'Coverage', awareness: 'Football IQ', elusiveness: 'Elusiveness',
  ballSecurity: 'Ball security', kickPower: 'Leg strength', kickAccuracy: 'Kick accuracy', jumping: 'Jumping', potential: 'Ceiling',
  workEthic: 'Coachability', composure: 'Competitiveness', leadership: 'Leadership', loyalty: 'Loyalty', ambition: 'Ambition',
  injuryRisk: 'Injury risk',
};

// ---------------------------------------------------------------- position groups (scouts specialise in these)

export const POSITION_GROUPS = ['passers', 'backs', 'oline', 'dline', 'linebackers', 'secondary', 'kickers'] as const;
export type PositionGroup = (typeof POSITION_GROUPS)[number];
export const GROUP_OF: Record<Position, PositionGroup> = {
  QB: 'passers', RB: 'backs', WR: 'backs', TE: 'backs', OT: 'oline', OG: 'oline', C: 'oline',
  DE: 'dline', DT: 'dline', LB: 'linebackers', CB: 'secondary', S: 'secondary', K: 'kickers', P: 'kickers',
};
export const GROUP_LABELS: Record<PositionGroup, string> = {
  passers: 'Quarterbacks', backs: 'Backs and receivers', oline: 'Offensive line', dline: 'Defensive line',
  linebackers: 'Linebackers', secondary: 'Secondary', kickers: 'Kickers',
};

// ---------------------------------------------------------------- schools

export type SchoolTier = 'power' | 'mid' | 'small' | 'lower';
export const SCHOOL_TIERS: readonly SchoolTier[] = ['power', 'mid', 'small', 'lower'];

export interface SchoolTierSpec {
  label: string;
  /** Share of schools in this tier. */
  share: number;
  /** Weight of this tier when a prospect's school is drawn (more players come from big programs). */
  prospectWeight: number;
  /** Added to a prospect's talent offset (overall points): big programs recruit better players. */
  talentShift: number;
  /** Stats here flatter a player by this many rating points (weaker opponents). */
  statInflation: number;
  /** Public signal (stats) noise is multiplied by this: stats against weak teams say less. */
  statNoise: number;
  /** Film and game-visit noise is multiplied by this: weak opposition hides flaws. */
  observeNoise: number;
}

// ---------------------------------------------------------------- methods

export type MethodId = 'film' | 'game' | 'allstar' | 'testing' | 'workout' | 'interview' | 'medical' | 'background';
export const METHOD_IDS: readonly MethodId[] = ['film', 'game', 'allstar', 'testing', 'workout', 'interview', 'medical', 'background'];

/** The parts of the scouting year. Each method is allowed in some of them. */
export type Window = 'fall' | 'allstar' | 'testing' | 'spring' | 'draft';

export interface MethodSpec {
  label: string;
  blurb: string;
  /** Budget points per assignment, before travel. */
  cost: number;
  /** Whether the scout travels to the prospect's region (adds the travel cost). */
  travels: boolean;
  /** When it can be done. */
  windows: readonly Window[];
  /**
   * Observation noise (rating points, one sd) per category it sees; a missing category is not observed. For methods
   * that measure, physical facets read off the exact numbers instead, trusted by the measurement noise (`measuredSd`).
   */
  sd: Partial<Record<Category, number>>;
  /** Character facets it sees (all five when absent). */
  characterKeys?: readonly PersonalityKey[];
  /** Records exact measurables (unless he skips the drills). */
  measures: boolean;
  /** Chance of finding each true character flag, and of clearing each false rumour. */
  flagFind: number;
  /** Noise grows at weaker schools (`observeNoise`). */
  schoolSensitive: boolean;
  /** Done by a scout (false: an event that reports on its own). */
  byScout: boolean;
}

// ---------------------------------------------------------------- scout biases

/** What a bias reacts to. `size`/`speed`/`production` are z-scores; `smallSchool`/`bigSchool` 0 or 1; `always` 1. */
export type BiasFeature = 'size' | 'speed' | 'production' | 'smallSchool' | 'bigSchool' | 'always';

export interface BiasSpec {
  label: string;
  blurb: string;
  feature: BiasFeature;
  /** Rating points added to an observation per unit of the feature, at strength 1. */
  points: number;
  /** Categories it skews. */
  categories: readonly Category[];
}

export const BIASES = {
  size: { label: 'Overrates size', blurb: 'Big bodies look like better players to him.', feature: 'size', points: 4, categories: ['skill', 'ceiling', 'physical'] },
  small_school: { label: 'Underrates small schools', blurb: 'Discounts anyone who did it against weak teams.', feature: 'smallSchool', points: -6, categories: ['skill', 'physical', 'mental', 'ceiling'] },
  big_program: { label: 'Dazzled by big programs', blurb: 'Gives big-program players the benefit of the doubt.', feature: 'bigSchool', points: 4, categories: ['skill', 'mental', 'ceiling'] },
  stopwatch: { label: 'Loves the stopwatch', blurb: 'Fast players get credit for skills they may not have.', feature: 'speed', points: 4, categories: ['skill', 'ceiling'] },
  production: { label: 'Falls for production', blurb: 'Big numbers convince him, whoever they came against.', feature: 'production', points: 4, categories: ['skill', 'ceiling'] },
  soft_character: { label: 'Soft on character', blurb: 'Believes every player he likes is a good kid.', feature: 'always', points: 10, categories: ['character'] },
  hard_grader: { label: 'Hard grader', blurb: 'Nobody is ever good enough.', feature: 'always', points: -4, categories: ['skill', 'physical', 'mental', 'ceiling'] },
  dreamer: { label: 'Sees ceilings everywhere', blurb: 'Every raw player is a future star to him.', feature: 'always', points: 6, categories: ['ceiling'] },
} as const satisfies Record<string, BiasSpec>;
export type BiasId = keyof typeof BIASES;
export const BIAS_IDS = Object.keys(BIASES) as BiasId[];

// ---------------------------------------------------------------- character flags

export interface FlagSpec { label: string; blurb: string; severity: 1 | 2 | 3 }
export const FLAGS = {
  academics: { label: 'Academic trouble', blurb: 'Was ruled ineligible for part of a season.', severity: 1 },
  effort: { label: 'Effort questions', blurb: 'Coaches say he coasts when the game is decided.', severity: 2 },
  clashes: { label: 'Clashed with coaches', blurb: 'Left a practice early after a shouting match.', severity: 2 },
  suspension: { label: 'Team suspension', blurb: 'Sat out games for breaking team rules.', severity: 2 },
  off_field: { label: 'Off-field incident', blurb: 'Was involved in a late-night incident away from the team.', severity: 3 },
} as const satisfies Record<string, FlagSpec>;
export type FlagId = keyof typeof FLAGS;
export const FLAG_IDS = Object.keys(FLAGS) as FlagId[];

// ---------------------------------------------------------------- the whole config

export interface ClassConfig {
  /** Prospects in a draft class. */
  size: number;
  /** Relative share of each position in a class. */
  positionMix: Record<Position, number>;
  /** Age at draft time: [age, weight]. */
  ages: readonly (readonly [number, number])[];
  /** A prospect's ratings centre on his position's baseline plus this talent offset (overall points). */
  talentMean: number;
  talentSd: number;
  /** Chance of a talent outlier, and the extra sd it adds on the good side (the top of the pyramid). */
  eliteChance: number;
  eliteSd: number;
  /** Spread of each rating around his talent level. */
  keySd: number;
  /** Growth to potential (overall points): base + perYoungerYear × (pivotAge − age), sd, never below 0. */
  growthBase: number;
  growthPerYoungerYear: number;
  growthPivotAge: number;
  growthSd: number;
  /** Injury risk 0–100: mean and sd. */
  injuryMean: number;
  injurySd: number;
  /** Chance a prospect carries at least one character flag; each flag's chance of being publicly rumoured; chance of a false rumour. */
  flagChance: number;
  rumorChance: number;
  falseRumorChance: number;
  /** Listed (program) height and weight exaggerate: inches and pounds added on average. */
  listedHeightBoost: number;
  listedWeightBoost: number;
  /** Top N by talent are invited to the league testing event; top N seniors to the all-star game. */
  testingInvites: number;
  allstarInvites: number;
  /** Chance an invited top-50 talent skips the testing drills (he is still interviewed and examined). */
  skipDrillsChance: number;
  /** Chance of each background story kind. */
  storyChance: Record<StoryKind, number>;
}

export type StoryKind = 'transfer' | 'position_change' | 'walk_on' | 'two_sport' | 'injury_history' | 'breakout' | 'captain' | 'late_start' | 'legacy';

export interface MeasureConfig {
  /** 40-yard time: base + (100 − speed) × perPoint, seconds. */
  fortyBase: number; fortyPerPoint: number; fortySd: number;
  /** Short shuttle: base + (100 − agility) × perPoint, seconds. */
  shuttleBase: number; shuttlePerPoint: number; shuttleSd: number;
  /** Vertical jump: base + acceleration × perPoint, inches. */
  verticalBase: number; verticalPerPoint: number; verticalSd: number;
  /** Broad jump: base + acceleration × perPoint, inches. */
  broadBase: number; broadPerPoint: number; broadSd: number;
  /** Bench reps: (strength − floor) × perPoint. */
  benchFloor: number; benchPerPoint: number; benchSd: number;
}

export interface KnowledgeConfig {
  /** Prior sd for a rating, for potential, a personality key, injury risk. */
  priorSd: number; potentialPriorSd: number; characterPriorSd: number; injuryPriorSd: number;
  /** Prior mean of a personality key and injury risk. */
  characterMean: number;
  /** Public signal (stats) noise on skill facets, one sd, before the tier's statNoise. */
  publicSd: number;
  /** Noise multiplier by a scout's listed skill 1…5 (index 0 = skill 1). */
  skillNoise: readonly number[];
  /** Skill observations of a player who changed position are this much noisier. */
  positionChangeNoise: number;
  /** z of the range shown (1.28 = an 80% band). */
  bandZ: number;
  /** How correlated facet errors are when they are combined into an overall (0 independent, 1 fully). */
  facetCorrelation: number;
}

export interface ScoutGenConfig {
  /** Hidden accuracy: a noise multiplier, lower is better. */
  accuracyMin: number; accuracyMax: number;
  /** Chance of 0, 1 or 2 biases. */
  biasCounts: readonly number[];
  /** Bias strength range. */
  biasMin: number; biasMax: number;
  /** Salary (budget points a year): base + perSkill × (mean listed skill − 1), ± jitter. */
  salaryBase: number; salaryPerSkill: number; salaryJitter: number;
  /** Listed skill at home and elsewhere: [min, max]. */
  homeSkill: readonly [number, number]; awaySkill: readonly [number, number];
  /** Position groups he is strong in, and their listed skill range; others get `otherGroupSkill`. */
  strongGroups: number; strongGroupSkill: readonly [number, number]; otherGroupSkill: readonly [number, number];
}

/** How much a prospect is worth to a team: the number boards sort by (truth for the game, estimates for you). */
export interface ValueConfig {
  /** value = now × overall + ceiling × potential + positionBonus − agePenalty × (age − ageFree) when older. */
  now: number;
  ceiling: number;
  positionBonus: Record<Position, number>;
  agePenalty: number;
  ageFree: number;
  /** Where a league-average starter at any position sits on the value scale. */
  anchor: number;
}

export interface ScoutingConfig {
  class: ClassConfig;
  value: ValueConfig;
  tiers: Record<SchoolTier, SchoolTierSpec>;
  methods: Record<MethodId, MethodSpec>;
  measure: MeasureConfig;
  knowledge: KnowledgeConfig;
  scouts: ScoutGenConfig;
  /** Travel cost in budget points between regions (same region 0). */
  travel: Record<Region, Record<Region, number>>;
  /** Where the all-star game is played. */
  allstarRegion: Region;
  /** Prospects one all-star assignment sees at once (one position group). */
  allstarGroupSize: number;
  season: SeasonConfig;
}

/** The scouting year: its weeks, the budget, staff limits, news and the media board. */
export interface SeasonConfig {
  /** Weeks of each window, in order: fall (games), all-star week, testing week, spring (workouts and visits). */
  fallWeeks: number; allstarWeeks: number; testingWeeks: number; springWeeks: number;
  /** Budget points a year; scouts' salaries come out of it, the rest pays for assignments. */
  budget: number;
  /** Staff size at the start, most and fewest; hiring pool size each year. */
  staffStart: number; staffMax: number; staffMin: number; poolSize: number;
  /** Assignments a scout can take per week, and in testing week (everyone is in one place). */
  tasksPerWeek: number; testingTasks: number;
  /** Cost of an interview or medical at the testing event (no travel). */
  eventCost: number;
  /** Chance per prospect per fall week of each kind of news. */
  news: { injured: number; bigGame: number; slump: number; suspended: number; returnsToSchool: number };
  /** Public-signal points a big game or a slump moves; potential points a serious injury costs. */
  newsSwing: number; injuryCost: number;
  /** Media board: size; its hype (sd of a sticky per-prospect term), weekly drift sd, big-program bonus, points per testing z (speed vs the class at his position). */
  boardSize: number; mediaHypeSd: number; mediaDriftSd: number; mediaBigSchool: number; mediaTestingHype: number;
  /** Weeks back that stock (rank change) is measured over. */
  stockWeeks: number;
  /** Speed z (vs the class at his position) that makes testing-week news, for players on the media board. */
  testingNewsZ: number;
  /** Media value points taken off per unresolved character rumour. */
  mediaRumorPenalty: number;
}

const near = 1, far = 2;

export const DEFAULT_SCOUTING_CONFIG: ScoutingConfig = {
  class: {
    size: 300,
    positionMix: { QB: 6, RB: 8, WR: 14, TE: 6, OT: 8, OG: 7, C: 3, DE: 9, DT: 8, LB: 10, CB: 12, S: 8, K: 1, P: 1 },
    ages: [[20, 1], [21, 4], [22, 5], [23, 3], [24, 1]],
    talentMean: -13, talentSd: 6, eliteChance: 0.07, eliteSd: 9, keySd: 5,
    growthBase: 7, growthPerYoungerYear: 2, growthPivotAge: 23, growthSd: 5,
    injuryMean: 30, injurySd: 14,
    flagChance: 0.14, rumorChance: 0.4, falseRumorChance: 0.04,
    listedHeightBoost: 0.7, listedWeightBoost: 5,
    testingInvites: 230, allstarInvites: 90, skipDrillsChance: 0.3,
    storyChance: { transfer: 0.12, position_change: 0.08, walk_on: 0.04, two_sport: 0.05, injury_history: 0.14, breakout: 0.16, captain: 0.12, late_start: 0.04, legacy: 0.05 },
  },
  value: {
    now: 0.45, ceiling: 0.55, agePenalty: 0.8, ageFree: 21, anchor: 75,
    positionBonus: { QB: 5, RB: -1, WR: 1, TE: 0, OT: 2, OG: -1, C: -1, DE: 2, DT: 0, LB: 0, CB: 1, S: 0, K: -12, P: -13 },
  },
  tiers: {
    power: { label: 'Top conference', share: 0.3, prospectWeight: 0.55, talentShift: 1.5, statInflation: 0, statNoise: 1, observeNoise: 1 },
    mid: { label: 'Mid conference', share: 0.3, prospectWeight: 0.27, talentShift: 0, statInflation: 2, statNoise: 1.3, observeNoise: 1.1 },
    small: { label: 'Small conference', share: 0.25, prospectWeight: 0.13, talentShift: -1.5, statInflation: 5, statNoise: 1.7, observeNoise: 1.25 },
    lower: { label: 'Lower division', share: 0.15, prospectWeight: 0.05, talentShift: -3, statInflation: 8, statNoise: 2.2, observeNoise: 1.4 },
  },
  methods: {
    film: { label: 'Film study', blurb: 'Hours of game tape: skills and technique, a feel for his reads.', cost: 1, travels: false, windows: ['fall', 'allstar', 'testing', 'spring'], sd: { skill: 7, mental: 9, physical: 12, ceiling: 11 }, measures: false, flagFind: 0, schoolSensitive: true, byScout: true },
    game: { label: 'Game visit', blurb: 'See him live: how he moves, how he competes.', cost: 2, travels: true, windows: ['fall'], sd: { physical: 6, skill: 8, ceiling: 10, character: 10 }, characterKeys: ['composure'], measures: false, flagFind: 0.15, schoolSensitive: true, byScout: true },
    allstar: { label: 'All-star week', blurb: 'A week of practices with the best seniors: one position group at a time.', cost: 2, travels: true, windows: ['allstar'], sd: { physical: 6, skill: 7, ceiling: 10, character: 10 }, characterKeys: ['composure'], measures: false, flagFind: 0, schoolSensitive: false, byScout: true },
    testing: { label: 'Proving Grounds', blurb: 'The league-wide testing event: exact size, speed and explosiveness.', cost: 0, travels: false, windows: ['testing'], sd: { physical: 2 }, measures: true, flagFind: 0, schoolSensitive: false, byScout: false },
    workout: { label: 'Private workout', blurb: 'Your stopwatch, your drills: exact numbers and a look at his footwork.', cost: 3, travels: true, windows: ['spring'], sd: { physical: 2, skill: 8 }, measures: true, flagFind: 0, schoolSensitive: false, byScout: true },
    interview: { label: 'Interview', blurb: 'Sit him down: football IQ, coachability, leadership, nerve.', cost: 2, travels: true, windows: ['testing', 'spring'], sd: { mental: 5, character: 7, ceiling: 14 }, characterKeys: ['workEthic', 'leadership', 'composure'], measures: false, flagFind: 0.3, schoolSensitive: false, byScout: true },
    medical: { label: 'Medical', blurb: 'Team doctors examine him: how likely he is to break down.', cost: 2, travels: true, windows: ['testing', 'spring'], sd: { medical: 6 }, measures: false, flagFind: 0, schoolSensitive: false, byScout: true },
    background: { label: 'Background check', blurb: 'Calls to coaches, teachers and old teammates: flags, true or false.', cost: 2, travels: false, windows: ['fall', 'allstar', 'testing', 'spring'], sd: { character: 6 }, characterKeys: ['loyalty', 'ambition', 'workEthic'], measures: false, flagFind: 0.85, schoolSensitive: false, byScout: true },
  },
  measure: {
    fortyBase: 4.22, fortyPerPoint: 0.021, fortySd: 0.03,
    shuttleBase: 3.9, shuttlePerPoint: 0.014, shuttleSd: 0.025,
    verticalBase: 18, verticalPerPoint: 0.2, verticalSd: 0.5,
    broadBase: 90, broadPerPoint: 0.35, broadSd: 1,
    benchFloor: 35, benchPerPoint: 0.55, benchSd: 1,
  },
  knowledge: {
    priorSd: 9, potentialPriorSd: 10, characterPriorSd: 18, injuryPriorSd: 15, characterMean: 50,
    publicSd: 8, skillNoise: [1.5, 1.25, 1, 0.85, 0.7], positionChangeNoise: 1.3, bandZ: 1.28, facetCorrelation: 0.45,
  },
  scouts: {
    accuracyMin: 0.7, accuracyMax: 1.5, biasCounts: [0.35, 0.45, 0.2], biasMin: 0.5, biasMax: 1.5,
    salaryBase: 4, salaryPerSkill: 4, salaryJitter: 2,
    homeSkill: [3, 5], awaySkill: [1, 4], strongGroups: 2, strongGroupSkill: [3, 5], otherGroupSkill: [1, 3],
  },
  travel: {
    east: { east: 0, north: near, south: near, west: far },
    north: { east: near, north: 0, south: far, west: near },
    south: { east: near, north: far, south: 0, west: near },
    west: { east: far, north: near, south: near, west: 0 },
  },
  allstarRegion: 'south',
  allstarGroupSize: 6,
  season: {
    fallWeeks: 12, allstarWeeks: 1, testingWeeks: 1, springWeeks: 4,
    budget: 160, staffStart: 4, staffMax: 6, staffMin: 1, poolSize: 6,
    tasksPerWeek: 1, testingTasks: 3, eventCost: 1,
    news: { injured: 0.003, bigGame: 0.006, slump: 0.005, suspended: 0.03, returnsToSchool: 0.004 },
    newsSwing: 3, injuryCost: 4,
    boardSize: 100, mediaHypeSd: 2, mediaDriftSd: 0.6, mediaBigSchool: 1.5, mediaTestingHype: 1.5,
    stockWeeks: 4, testingNewsZ: 1.6, mediaRumorPenalty: 2,
  },
};
