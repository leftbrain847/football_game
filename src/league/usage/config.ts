/**
 * Settings for the adaptive league's team makeup and player usage (./index.ts): who plays where, how often starters
 * rest, what each position is worth and what each player is worth, all learned from the league's own film the way a
 * player's decisions are (engine `Tendencies`): today's rule is the prior, the evidence is shrunk toward it by how
 * much there is, times the staff's trust, bounded, with a little exploration. With no film every number here leaves
 * the league exactly as it was (ratings and fixed shares decide).
 */
import type { Position } from '../../franchise/positions';
import type { ChartSlot } from '../../franchise/chart/config';

export interface UsageConfig {
  /** Off: an adaptive league's usage, rotation and team makeup are today's rules (ratings and fixed numbers), no film kept. */
  enabled: boolean;
  /** Each season's evidence is added to the career's after the career's is multiplied by this (recent film counts more). */
  decay: number;
  /** Production: a player's EPA a snap at a slot against his team's side, shrunk toward what his ratings expect. */
  production: {
    /** Snaps of prior (at the ratings' expectation) his evidence is shrunk toward. */
    priorSnaps: number;
    /**
     * Overall points per point of shrunk EPA a snap above his expectation, at least: where the film says a position's
     * overall predicts EPA (slope s a point), a point of EPA is worth 1 / s points, up to `maxPointsPerEpa`.
     */
    pointsPerEpa: number;
    maxPointsPerEpa: number;
    /** The most production moves his worth, either way (overall points). */
    maxPoints: number;
  };
  /**
   * One row per man (./learn.ts `UsageState.men`): what the film says about a kind of man (a height, a weight, an
   * attribute's slope) is counted in men, so the staffs keep each man's career residual at each role position he
   * played and rebuild the bins and the barred regression from those rows at every fold. A man's error against his
   * overall largely stays with him, so his six seasons are one man's word; counted as six they made noise look like
   * evidence (docs/decisions/every_attribute_evaluated.md). Kept only with one of the switches that reads it on
   * (`heights.enabled`, `bodies.byPlayers.enabled`, `ratings.minZ` above 0).
   */
  men: {
    /**
     * A man's career is multiplied by this before each new season is added: the memory of everything counted in men
     * (the bins' means and the regression's slopes, and the test each is held to). Its own number, apart from `decay`:
     * a kind of man is judged by how many men of that kind there have been, and they come in slowly, so this memory is
     * longer than a player's own evidence needs. The cost of a longer one: slower to let go when a rule changes.
     */
    decay: number;
    /**
     * A row whose weight (snaps of evidence, decayed) has fallen under this is dropped, so the state stays bounded: a
     * man who has left the league is kept only while his film still counts.
     */
    minWeight: number;
    /** Each bin's residual is taken against its position's own mean (the regression is centred the same way). */
    centre: boolean;
  };
  /** Bodies on the field: every player's residual (EPA a snap past his ratings' expectation) by `<role position>:<weight bin>`. */
  bodies: {
    priorSnaps: number;
    /** Overall points per point of shrunk residual EPA a snap (the position's 1 / slope when larger, to `production.maxPointsPerEpa`), times trust. */
    pointsPerEpa: number;
    maxPoints: number;
    /** Snaps a body needs at a position before a staff moves a man there on its strength alone. */
    minSnaps: number;
    /** Weight bin (pounds). */
    binLb: number;
    /** Draft and free agency: a body's points over this are its value preference (a multiplier on top of 1, as `prefs.ts`). */
    prefPoints: number;
    /**
     * The weight bins believed as the height bins are (`BinRule`, ./learn.ts): by men, and only when clear of their own
     * noise. On, a bin is its men's line, rebuilt from their rows at every fold (`men`; lines of another length start
     * over), its mean is shrunk by `priorPlayers`, says nothing under `minPlayers` or within the bar (`minZ` standard
     * errors, more with few men) of zero, and a body is tried at a position by `minPlayers` (not `minSnaps`, in season
     * or out). Off: shrunk by snaps (`priorSnaps`, `minSnaps`), as it was, and saved lines are untouched.
     */
    byPlayers: { enabled: boolean; priorPlayers: number; minPlayers: number; minZ: number };
  };
  /**
   * Heights on the field (J, 2026-12-26: "if x truly drives y and y truly drives a meaningful change to epa ... then x
   * should be found and drafted for"): a body is height and weight, so next to `bodies` every player-season's residual
   * is also kept by `<role position>:<height bin>`. It is the residual left after his weight bin's own learned effect
   * (the shrunk mean `bodies` gives his weight), so a tall and heavy man is not counted twice: weight keeps everything
   * it had, height gets what weight does not explain. Same decay and the same uses as `bodies` (depth charts, moves,
   * trials, the draft, free agency); its points add to the weight's.
   *
   * Its evidence is counted in men, not snaps or seasons: what a man does past his overall is largely the same error on
   * every snap and in every season he plays, so a career of one man is one piece of evidence about his height. Each bin
   * is rebuilt at every fold from its men's rows (`men`) and keeps, beside its snap weight, how many men stand behind
   * it (the effective number: all of them when they played alike, about one when one man played nearly all of it), and
   * it is shrunk and gated by that count, as the regression beside it (`ratings.priorPlayers`, `ratings.minPlayers`).
   *
   * And a height must stand clear of its own noise (`minZ`), the rule position value already keeps (`value.minScaleZ`:
   * "a regression that can't tell its slope from noise must not move a weight"): the men of one height differ, so their
   * mean has a standard error, and a mean chance alone would give is worth nothing (`heightMean`, ./learn.ts).
   */
  heights: {
    /** Off: height is worth nothing to a staff, nothing kept (the league as it was before heights). */
    enabled: boolean;
    /** A bin's mean is shrunk as if this many more men of that height showed nothing. */
    priorPlayers: number;
    /**
     * A height (its bin and half of each neighbour's) with fewer men than this says nothing: no points, no
     * preference, and no move on the body's strength alone.
     */
    minPlayers: number;
    /**
     * A height's mean must be more than this many of its own standard errors from zero to be worth anything; past that
     * it counts by how far past (1 − (bar × error / mean)²). 2: about one bin in twenty passes on chance alone, and
     * then only just. With few men the bar is higher (`barAt`, ./learn.ts), so the odds stay those.
     */
    minZ: number;
    /** Overall points per point of shrunk residual EPA a snap (the position's 1 / slope when larger, as `bodies`), times trust. */
    pointsPerEpa: number;
    /** The most a height moves a man's score, either way (overall points): what all his other attributes together may (`ratings.maxPoints`). */
    maxPoints: number;
    /** Height bin (inches). */
    binIn: number;
    /** Draft and free agency: a height's points over this are its value preference (a multiplier on top of 1). */
    prefPoints: number;
    /** The most a height preference moves a draft or free-agent value, either way. */
    maxPref: number;
  };
  /**
   * Ratings on the field (J, 2026-12-25: "getting ... all rule changes to influence how ... teams draft"): which
   * ratings produce at each role position, past what overall already expects. Every player-season's residual (the same
   * one `bodies` reads) is regressed on his ratings, all of them at once (ridge), so when a rule starts paying for
   * something (hurdles: agility, jumping) the ratings behind it gain value there, and lose it when it stops. The result
   * moves depth charts, a player's worth and draft boards.
   *
   * It runs over every evaluated attribute of a player, not only his ratings (J, 2026-12-26: "EVERY attribute about a
   * player ... should always be getting evaluated"): the one list in ./attributes.ts, every rating and every body
   * measure (`measures`). What it regresses is the residual left after the weight and height bins' own effects
   * (`bodies`, `heights`), so the bins and the regression add without counting one effect twice: the bins take what a
   * size does, bends and all; the regression takes what is left, over every attribute.
   */
  ratings: {
    /** Off: ratings are worth what overall says, nothing kept. */
    enabled: boolean;
    /**
     * Body measures (height, weight) as features next to the ratings.
     * Off: the regression is over the ratings alone and reads the residual before the bins, exactly as it did before
     * measures (the ablation switch; sums kept under the other list start over either way).
     */
    measures: {
      enabled: boolean;
      /**
       * A standard deviation of a measure, as the film itself has it at the position (the snap-weighted spread of the
       * men who played there, from the regression's own sums), is this many points to the ridge: a rating's spread at
       * a position is about 8-12 points, so the ridge treats a measure as it treats a rating, whatever bodies the
       * league has (ordinary ones, or a sandbox's 54 to 96 inch receivers).
       */
      sdPoints: number;
    };
    /**
     * The ridge, in rating points squared: each rating's slope is pulled toward zero as if every rating had this much
     * more spread with no effect. Larger: slower to believe, steadier with few players.
     */
    ridge: number;
    /** The fit is shrunk as if this many more player-seasons showed nothing. */
    priorPlayers: number;
    /** No value from fewer player-seasons than this at a position. */
    minPlayers: number;
    /**
     * An attribute's slope must be more than this many of its own standard errors from zero to be worth anything; past
     * that it counts by how far past (1 − (bar × error / slope)²), the rule the bins keep. 0: every slope counts as
     * fitted (as it was), and the sums are kept as they were, a term a player-season; above 0 the sums are rebuilt at
     * every fold from the men's rows (`men`), a term a man, and hold two more numbers (Σw·y², Σw²: the residual spread
     * and the effective number of men), `priorPlayers` and `minPlayers` then count men, and sums kept without the two
     * start over.
     */
    minZ: number;
    /** Overall points per point of expected residual EPA a snap (the position's 1 / slope when larger, as `bodies`), times trust. */
    pointsPerEpa: number;
    /** The most a man's ratings move his score, either way (overall points). */
    maxPoints: number;
    /** Draft: his rating points over this are his value preference (a multiplier on top of 1), held to ±`maxPref`. */
    prefPoints: number;
    maxPref: number;
  };
  /** Depth chart moves across positions (each offseason). */
  moves: {
    /** Slots a staff may move a man into from another position (scrimmage slots; kickers and returners stay as they are). */
    slots: readonly ChartSlot[];
    /** Overall points (position-weighted) a move must gain over leaving everyone where he is. */
    margin: number;
    /** A player's own snaps at the slot before his evidence alone can move him there. */
    minOwnSnaps: number;
    /** The overall points a man off his position gives up when his position isn't on the slot's list at all. */
    farPenalty: number;
    /** At most this many moves a team an offseason (trials included). */
    maxPerTeam: number;
  };
  /** Exploration: a staff now and then tries a body its film (or nobody's yet) says might work at a slot. */
  explore: {
    /** Chance a team tries one man somewhere new in an offseason (seeded per league, team and year). */
    chance: number;
    /** Slots tried. */
    slots: readonly ChartSlot[];
    /** The trial man's position-adjusted overall there may be at most this far below the incumbent's. */
    maxGap: number;
    /** A body untried at a slot (fewer snaps than `bodies.minSnaps`) counts as this edge (overall points): curiosity. */
    curiosity: number;
  };
  /**
   * In season (J, 2026-12-06): after each regular-season week every staff reads its usage film again (career plus the
   * season so far) and may change its chart for the next week: promote a backup over the starter in his slot, or move a
   * man across positions (the offseason's `moves` rule), stricter than the offseason (more film, a bigger margin, few
   * changes a week, rare trials). Pins always win; the hurt stay where they are (the injury ledger sits them).
   */
  inSeason: {
    /** Off: charts change only in the offseason (as before). */
    enabled: boolean;
    /** No change before this many regular-season weeks are played (a week's film is too little to read). */
    fromWeek: number;
    /** At most this many changes a team a week (promotions and moves together, trials included). */
    maxPerWeek: number;
    /** Overall points (position-weighted for a move) a change must gain: a backup's score over the starter's. */
    margin: number;
    /** Each man's own snaps at the slot (career, decayed, plus the season so far) before his evidence counts. */
    minOwnSnaps: number;
    /** Snaps a body's weight needs at a position before a man is moved there on its strength alone (a height's bar is `heights.minPlayers`, in season as out). */
    bodyMinSnaps: number;
    /** Backups looked at for a promotion: the first this many in the starter's slot who start nowhere else on his side. */
    promoteDepth: number;
    /** Chance a team tries one man somewhere new in a week (seeded per league, team, year and week). */
    trialChance: number;
    /** A change stands this many weeks: its men and slot aren't changed again before then (no flip-flopping on a week's noise). */
    holdWeeks: number;
    /** Putting back a man who lost that slot earlier this season takes this gain (overall points), not `margin`. */
    undoMargin: number;
  };
  /** Rotation shares: logit(prior share) moved by the shrunk on/off EPA edge of each slot's starter. */
  rotation: {
    /** Snaps with the starter off (resting) of prior at no edge. */
    priorSnaps: number;
    /** Logit per point of EPA a snap the starter's snaps beat his sub's, times trust. */
    perEpa: number;
    /** The most the logit moves, either way. */
    maxShift: number;
    /** Shares stay in [floor, ceiling]. */
    floor: number;
    ceiling: number;
  };
  /**
   * Position value, from two pieces of film, each a ratio on the prior weight (both 1 with no film):
   * - the swing: the EPA a one-sd better man at a position swings (his side's EPA a snap on his overall), shrunk toward
   *   the prior's share of the league's swing by its own standard error; nothing moves until the league's swing is
   *   clearly there (`minScaleZ`): a regression that can't tell its slope from noise must not move a weight;
   * - the ball: how often the play goes to a position's men (touches a snap at the role) against the standard game's
   *   rate (`touch`), so a rule that takes the ball away from a position takes its value too.
   */
  value: {
    /** Player-seasons of prior a position's slope is shrunk toward when production converts EPA to points. */
    priorPlayers: number;
    /** The prior's spread for a position's swing, as a share of its prior swing (smaller: the film moves it less). */
    priorCv: number;
    /** The league's swing (scale) must be this many standard errors above zero before any position's swing counts. */
    minScaleZ: number;
    /** Touches a snap per man at each ball-handling position in the standard game (the prior; measured, 8-team adaptive league, 5 seasons). */
    touchRate: Partial<Record<'RB' | 'TE' | 'WR', number>>;
    /** Snaps of prior at the standard rate each position's touch rate is shrunk toward. */
    touchPriorSnaps: number;
    /** The ball's ratio = (shrunk rate / standard rate) ^ this. */
    touchExp: number;
    /** Learned weight / prior weight stays within [1 / maxRatio, maxRatio]. */
    maxRatio: number;
    /** Snaps a player-season needs to count in a position's slope. */
    minSnaps: number;
    /** Free agency: overall points per unit of (learned / prior − 1). */
    faPoints: number;
  };
  /**
   * One worth for a man in every decision (docs/decisions/every_attribute_evaluated.md, "Drafted for"). On: the draft
   * and free agency add the film's points for him at his position (`UsageModel.attrPoints`: his weight bin's, his
   * height bin's, his attributes') straight to his overall, as depth charts do, and the talent valuation prices that
   * overall; the separate value multipliers from the same film (`bodyPrefs`, `heightPrefs`, `ratingPrefs`, a few
   * percent of a value at most) are not handed to them. Off: the multipliers, as before.
   */
  oneWorth: {
    enabled: boolean;
    /**
     * The most a team's film moves a prospect's price on its draft board, either way (overall points, the sum of his
     * weight bin's, height bin's and attributes'; `DraftState.usagePointsMax`). Only the price: a board's value is
     * exponential in overall, every other decision adds and compares points, held by the parts' own caps. 7 is the board's `doublingPoints`: at most twice or half his value. Measured with
     * the noise bars on at 2.5 (the decision file): an 8-team league gave no prospect more than 0.2 points in four
     * seasons; a 32-team league gave up to +11.3 and -6.5 after its first season (3% of team-prospect pairs past 7,
     * gone by the second season, so chance), which uncapped is x3.1 on a value.
     */
    maxDraftPoints: number;
  };
  /**
   * Practice after a rule change (src/league/trait_practice.ts, docs/decisions/trait_practice.md): what the league's
   * house rules pay for and what its physics reward (docs/decisions/physics_practice.md), found by replaying practice
   * snaps with every attribute moved, and read into every man's worth.
   */
  traits: {
    enabled: boolean;
    /** How far each attribute is moved up and down: about two spreads of a position's men. */
    step: { rating: number; heightIn: number; weightLb: number };
    /**
     * What a change to the physics is practiced with instead. The luck of two different plays does not cancel there as it
     * does for a house rule, and it hardly grows (4 to 12%) however far the men are moved, so a wider nudge shows an
     * attribute through it, though some read low that way. Bodies less far: where weight counts for more, the engine's cap
     * (`body.maxUnits`) stops counting pounds that far out, and an effect measured past it fades. And twice the snaps
     * (docs/decisions/physics_practice.md, "Changes that remake every play").
     */
    physics: { step: { rating: number; heightIn: number; weightLb: number }; firstSnaps: number; snaps: number };
    /**
     * Snaps in each of the two runs: the first season under a rule, and every one after (which add to it, `memory`). Then
     * the most, when the rule has not yet paid `minPaid` times. J, 2026-12-28: 500 twice; measured over five leagues, that
     * found jumping under a hurdle rule in two, so the first season runs 1,000 twice.
     */
    firstSnaps: number;
    snaps: number;
    minPaid: number;
    maxSnaps: number;
    /** Every so many snaps, a rule that would miss `minPaid` by `maxSnaps` even if it has been unlucky so far is given up on for the season (`paysTooSeldom`). */
    lookEvery: number;
    /** A first run given up on after this many snaps (or its full count, if that is fewer) still gets its second run and is kept for the seasons to come; sooner, and the next season starts afresh. */
    keepSnaps: number;
    snapsPerGame: number;
    /** Pairs of replays of a snap the rules ruled on (one of any other). */
    hitDraws: number;
    /** What a season's practice still counts for the next, under the same rules. */
    memory: number;
    /**
     * Standard errors a trait must stand clear of zero by: each run, the same way, and the two together. Measured on
     * twelve practices (3,300 position-traits): together, nothing without a football reason passed 3.8.
     */
    minEach: number;
    minZ: number;
    /**
     * Overall points a point of EPA a snap is worth, by position: 1 over what one more point of overall there is worth
     * in the standard game, measured (2026-12-28: 17,280 practice pairs in two 32-team leagues); `rest` (the film's own
     * ceiling, `production.maxPointsPerEpa`) where a point is worth less than that or could not be told from nothing.
     */
    perEpa: Partial<Record<Position, number>> & { rest: number };
    /** The most the traits move a man's worth, either way (overall points): what his attributes on film may (`ratings.maxPoints`). */
    maxPoints: number;
    /** A report's look at the two runs' sums (tests); absent in the game. */
    trace?: (runs: { a: unknown; b: unknown }) => void;
  };
  /** Roster targets by position: the plan's counts moved by learned value and by how many men a position really used. */
  targets: {
    /** Exponent on learned / prior value. */
    valueExp: number;
    /** Snaps a man needs in a season to count as used at his role position. */
    usedSnaps: number;
    /** Weight (0–1) of the used count (plus `cushion`) against the value-scaled plan. */
    usedWeight: number;
    /** Spare men kept beyond those used. */
    cushion: number;
  };
}

export const DEFAULT_USAGE_CONFIG: UsageConfig = {
  enabled: true,
  decay: 0.6,
  production: { priorSnaps: 400, pointsPerEpa: 60, maxPointsPerEpa: 300, maxPoints: 15 },
  // Memory 0.8 (a season counts half after three more), longer than `decay`: measured on whole leagues, it kept a real
  // height effect found once found and let no more noise through than 0.6 (docs/decisions/every_attribute_evaluated.md).
  men: { decay: 0.8, minWeight: 10, centre: true },
  bodies: { priorSnaps: 600, pointsPerEpa: 60, maxPoints: 40, minSnaps: 150, binLb: 20, prefPoints: 80, byPlayers: { enabled: true, priorPlayers: 30, minPlayers: 12, minZ: 2.5 } },
  // On since 2026-12-27 (J: "switch everything on"); the bar at 2.5 is the independent review's recommendation, not a number J chose, and is unmeasured (measurements were at 2). The switch-on was these four defaults: `heights.enabled`, `ratings.measures.enabled`,
  // `ratings.minZ` 2.5, `bodies.byPlayers.enabled`). The regression's own trust in film (`ratings`: prior 30
  // player-seasons, none under 12) and its cap, and position value's bar for telling a number from noise
  // (`value.minScaleZ`, 2 standard errors);
  heights: { enabled: true, priorPlayers: 30, minPlayers: 12, minZ: 2.5, pointsPerEpa: 60, maxPoints: 10, binIn: 2, prefPoints: 80, maxPref: 0.25 },
  // On since its fingerprint re-pin (2026-12-25); body measures in it and its standard-error bar are on since 2026-12-27. Ridge 150: a rating's spread at a position is about 8-12 points (variance near
  // 100), so a rating needs more than a position's worth of clean evidence before it is believed.
  ratings: { enabled: true, measures: { enabled: true, sdPoints: 10 }, ridge: 150, priorPlayers: 30, minPlayers: 12, minZ: 2.5, pointsPerEpa: 60, maxPoints: 10, prefPoints: 80, maxPref: 0.25 },
  moves: {
    slots: ['RB', 'RB2', 'X', 'Z', 'H', 'Y', 'Y2', 'LT', 'LG', 'C', 'RG', 'RT', 'LE', 'LDT', 'RDT', 'RE', 'WLB', 'MLB', 'SLB', 'CB1', 'CB2', 'NB', 'FS', 'SS'],
    margin: 2,
    minOwnSnaps: 120,
    farPenalty: 12,
    maxPerTeam: 2,
  },
  explore: { chance: 0.35, slots: ['RB', 'RB2', 'H', 'Y', 'LE', 'RE', 'SLB', 'SS'], maxGap: 10, curiosity: 3 },
  inSeason: { enabled: true, fromWeek: 3, maxPerWeek: 1, margin: 4, minOwnSnaps: 200, bodyMinSnaps: 300, promoteDepth: 2, trialChance: 0.02, holdWeeks: 4, undoMargin: 8 },
  rotation: { priorSnaps: 300, perEpa: 4, maxShift: 1, floor: 0.4, ceiling: 0.97 },
  traits: { enabled: true, step: { rating: 20, heightIn: 4, weightLb: 30 }, physics: { step: { rating: 40, heightIn: 6, weightLb: 45 }, firstSnaps: 2000, snaps: 1000 }, firstSnaps: 1000, snaps: 500, minPaid: 80, maxSnaps: 2000, lookEvery: 100, keepSnaps: 1000, snapsPerGame: 60, hitDraws: 3, memory: 0.8, minEach: 2, minZ: 4, perEpa: { QB: 185, RB: 127, rest: 300 }, maxPoints: 10 },
  // On since 2026-12-27 (docs/decisions/switch_on_2.md): drafts and free agency move from the first offseason with film.
  oneWorth: { enabled: true, maxDraftPoints: 7 },
  value: { priorPlayers: 60, priorCv: 0.5, minScaleZ: 2, touchRate: { RB: 0.54, TE: 0.135, WR: 0.087 }, touchPriorSnaps: 2000, touchExp: 0.5, maxRatio: 2.5, minSnaps: 50, faPoints: 6 },
  targets: { valueExp: 0.5, usedSnaps: 40, usedWeight: 0.5, cushion: 1 },
};

/** The settings a physics change is practiced with: `traits.physics` over the defaults, and whatever a league's own config states (`over`) over both. */
export const physicsPractice = (over: Partial<UsageConfig['traits']> = {}): UsageConfig['traits'] => ({ ...DEFAULT_USAGE_CONFIG.traits, ...(over.physics ?? DEFAULT_USAGE_CONFIG.traits.physics), ...over });
