import type { DefenseRole, ReceiverRole } from './disk';
import type { RunConfig } from './run';
import type { LearnPrior } from './learning';

/**
 * Shells: who plays deep, who plays man and who plays zone underneath (`assignCoverage`). `zone`: two deep (the
 * safeties), the rest underneath. `cover3`: three deep (both outside corners and the middle safety), the rest
 * underneath. `man`, `hybrid` (man under, two deep). `cover1`: man, with the deepest safety (nearest the ball) free in
 * the deep middle. `quarters`: four deep (both outside corners and both safeties).
 */
export const SHELLS = ['zone', 'cover3', 'man', 'hybrid', 'cover1', 'quarters'] as const;
export type Shell = (typeof SHELLS)[number];

/**
 * Every call a defense can make: the six shells as they are, and the counter calls, each a shell played with a
 * technique or a different set of zone rules (`DefensePolicyConfig.calls`): `sink` (Cover 2 sink: the underneath
 * zones drop to the depth of the digs and wall them, letting the drags go), `trap` (Cover 2 trap: the corners squat
 * the flats), `runBlitz` (a safety rolled into the box, which fires its gaps at the snap; one more rusher on a
 * pass, man behind it), `tampa` (Tampa 2: the Mike runs the deep middle, the halves widen, the four under wall the
 * digs) and `poach` (quarters with the safeties robbing an in-breaker under them when nothing runs vertical on their
 * side).
 */
export const COVERAGE_TYPES = [...SHELLS, 'sink', 'trap', 'runBlitz', 'tampa', 'poach'] as const;
export type CoverageType = (typeof COVERAGE_TYPES)[number];

/** Settings a call changes for its own snaps (`resolveConfig` layers them on top of everything else). */
export interface CallRules {
  defense?: {
    zone?: Partial<ZoneGeometry>;
    match?: Partial<ZoneMatchRules>;
    man?: Partial<Omit<ManTechnique, 'rolePenalty'>>;
    ballBreak?: Partial<BallBreak>;
  };
  run?: {
    lbReadMs?: number;
    penetration?: Partial<RunConfig['penetration']>;
    fit?: Partial<Omit<RunConfig['fit'], 'flow'>>;
  };
}

/** A call: the shell it plays, the techniques on top of it (each one's rules are in `DefensePolicyConfig`) and its own rules. */
export interface CallTechniques {
  shell: Shell;
  /** The widest underneath defenders squat the flats (`defense.trap`). */
  trap: boolean;
  /** A safety rolls into the box and the box fires its gaps at the snap; more rushers on a pass (`defense.runBlitz`). */
  runBlitz: boolean;
  /** The middle linebacker runs the deep middle between the deep halves (`defense.tampa`). */
  tampa: boolean;
  /** The inside deep zones (quarters' safeties) rob an in-breaker under them when nothing runs vertical on their side (`defense.poach`). */
  poach: boolean;
  /** Changes to the defense's settings on this call (none: `{}`). */
  rules: CallRules;
}

/**
 * The trap (`calls.trap`): the widest underneath defender on each side (the corner in Cover 2) squats the flat at
 * `depthYds` instead of the underneath depth, carries no vertical further than `carryYds` past it (the deep half has
 * him), and breaks on a throw `reactMs` after it within `rangeYds` (hitches, outs, the flat). Behind him and outside
 * the deep half is the hole: the corner route and the fade.
 */
export interface TrapRules {
  depthYds: number;
  carryYds: number;
  reactMs: number;
  rangeYds: number;
}

/**
 * The run blitz (`calls.runBlitz`): the safety who isn't free lines up `boxDepthYds` off the ball, `boxOffsetYds` to
 * the right of it, and plays in the box (blocked by the line, a run fit). On a pass the linebackers and the box safety
 * have committed to the run: they attack a spot `biteDepthYds` off the line for `biteMs` (shortened by awareness, like
 * play action) before they get back to their man, so the quick game behind them is open; `extraRushers` more
 * linebackers rush on top of the call's blitzers (default none). The call's `rules` do the rest: the linebackers read
 * run at the snap and fill into the backfield, the line slants into gaps (more penetration).
 */
export interface RunBlitzRules {
  boxDepthYds: number;
  boxOffsetYds: number;
  biteMs: number;
  biteDepthYds: number;
  extraRushers: number;
}

/**
 * The shade (a whole defense leaning toward a side): every defender's alignment slides `yds` across the field, to the
 * offense's right (+x, the field's frame: a flipped offense doesn't flip it) when positive, to the left when negative.
 * `yds` is held to ±`maxYds`, and nobody is pushed past `formation.defenseSidelineMarginYds` from a sideline (a man
 * already outside it stays where he was rather than going further out). `yds` 0 (the default) moves nobody: the
 * alignment is exactly the unshaded one. Only where they line up moves; the call's zones and landmarks are its own.
 */
export interface ShadeRules {
  yds: number;
  maxYds: number;
}

/**
 * A defender's job, set by the coach (`defense.duties`, defender id -> duty). Sport-neutral kinds: `guard` (stay with
 * one named opposing player: man coverage), `cover` (hold an area of the field: zone / space, named in `defense.areas`),
 * `watch` (spy: shadow the named man, or the passer when none is named), `pressure` (rush the passer). A man with a duty is out of the call's shell and the others fill around him. A lineman (a rushing role) or a linebacker with a valid `guard` / `cover` / `watch` drops out of the rush and plays it (J, 2026-12-13; a linebacker with one is also not the blitzer, the next one goes); a lineman with `pressure` or no duty rushes as before, and `pressure` puts any man in the rush. A bad duty (unknown man, unknown target or area, or a man not in coverage: one rushing) is
 * ignored and he plays the call's own job. No duties (the default) = the call exactly as it was.
 */
export type Duty =
  | { kind: 'guard'; targetId: string }
  | { kind: 'cover'; area: string }
  | { kind: 'watch'; targetId?: string }
  | { kind: 'pressure' };

/** A named area for `cover` duties (football's landmarks): `x` yards from the ball (+ = the offense's right), `y` yards past the line (scaled near the goal like any zone), `deep` = played over the top. */
export interface DefenseArea {
  x: number;
  y: number;
  deep: boolean;
}

/**
 * Tampa (`calls.tampa`): on a two-deep shell, the linebacker nearest the ball drops to the deep middle, `depthYds` past
 * the line, and plays it as a deep zone (the seams between the halves are his), so the halves can widen to the
 * outermost verticals (`zone.deepCarry`). Four are left underneath. On a run he plays pass until the secondary's
 * read (`run.secondaryReadMs`), like any deep zone.
 */
export interface TampaRules {
  depthYds: number;
}

/**
 * The poach (`calls.poach`): on a four-deep shell, each inside deep zone (a quarters safety) owns the verticals on his
 * side of the ball (between the ball and the widest deep zone, who carries #1). While none is running at him, he robs
 * the nearest man breaking across under him: one running at least `acrossRatio` times as fast across as upfield,
 * between `minDepthYds` and `maxDepthYds` past the line, on his side of the ball and heading toward the middle (the dig
 * and the deep in). He drives at where the man will be `leadS` ahead, `cushionYds` on top of him, so the throw is
 * contested and the catch is tackled where it's made (a dig caught in quarters ran 10–12 yards after the catch, under
 * deep zones that had bailed over a stem that broke off). His landmark is `depthYds` past the line. The hole is behind
 * him: a hitch pulls him down into the window and the slot's corner route runs past him (des_moines_polestars.2028.1,
 * +0.8 EPA a snap over the matrix average in `test/realism/matrix.tune.ts`), and there are only three underneath zones.
 */
export interface PoachRules {
  depthYds: number;
  minDepthYds: number;
  maxDepthYds: number;
  acrossRatio: number;
  leadS: number;
  cushionYds: number;
  /** Before anyone breaks, he sits this many yards inside the widest man on his side at the window's depth, `cushionYds` on top of him. */
  windowYds: number;
  /** He reads the passer: he sees a throw this many ms after it (a deep zone's is `ballBreak.deepReactMs`). */
  reactMs: number;
}

/** Zone landmarks, measured from the LOS and sidelines. */
export interface ZoneGeometry {
  /** Depth of underneath zones past the LOS, in yards. */
  underneathDepthYds: number;
  /** Depth of deep zones past the LOS, in yards. */
  deepDepthYds: number;
  /** Outermost zone distance from the sideline, in yards. */
  sidelineMarginYds: number;
  /** A zone defender plays a receiver within this distance of its landmark, in yards. */
  radiusYds: number;
  /** Deep zones: outermost landmark distance from the sideline (deep halves / thirds), in yards. */
  deepSidelineMarginYds: number;
  /** Cover 3: the outside deep thirds' landmarks sit this far from the sideline, in yards. */
  thirdsSidelineMarginYds: number;
  /** A deep defender plays a receiver within this distance of his landmark, in yards. */
  deepRadiusYds: number;
  /** A deep defender stays this far past the receiver he's playing (over the top), in yards. */
  deepCushionYds: number;
  /** A deep defender adds this many seconds of the receiver's downfield speed to his cushion (he bails before he's beaten). */
  deepBailS: number;
  /** An underneath defender sits this far past the receiver he's walling off (negative = underneath him), in yards. */
  underneathCushionYds: number;
  /** An underneath defender carries a receiver no deeper than this past his landmark (the deep zone takes over), in yards. */
  carryYds: number;
  /** Underneath defenders play this far inside the receiver (toward the ball), in yards. */
  leverageYds: number;
  /**
   * Deep lanes: a deep zone owns a strip of the field across (`deepRadiusYds` either side of his landmark, to the
   * sideline on a side where he's the widest deep zone), at every depth, instead of a circle round his landmark. A man
   * releasing vertical anywhere in the strip is a threat from the line: the deep defender stays over the top of the
   * deepest one (not only the one he's watching), splits the outermost two across, and breaks on any ball coming down in
   * his lane past the underneath zones. Off = the circle (the old rule: an outside receiver was outside the circle until
   * he was nearly level with the safety, who stood on his landmark until then and was run past).
   */
  deepLane: boolean;
  /**
   * Deep lanes: a man counts as running vertical at the deep zone (to bail over) when his upfield speed is at least this
   * many times his speed across (1.5: within about 34° of straight upfield). A slant or a crosser is left to the
   * underneath zones; the deep man sits over him at his landmark's depth.
   */
  laneVerticalRatio: number;
  /**
   * Deep carry (`carryDeep`): with at least `deepCarryMinDeep` deep zones, the widest one on each side carries the
   * outermost man running deep in his lane, over the top and on his line (`deepCarryLeverageYds` inside him), and the
   * deep zones inside him play the rest. Off = he splits the outermost two in his lane (a corner in a deep third stood
   * between a go route on the sideline and a seam 20 yards inside, and was beaten by both).
   */
  deepCarry: boolean;
  deepCarryMinDeep: number;
  deepCarryLeverageYds: number;
}

/** Man-coverage technique. */
export interface ManTechnique {
  /** Downfield cushion kept on the receiver, in yards. */
  cushionYds: number;
  /** Off coverage: a defender this far (or less) past his receiver holds his depth instead of coming downhill to the cushion, in yards. */
  maxCushionYds: number;
  /** Inside leverage: the defender plays this far inside the receiver (toward the ball), in yards. */
  leverageYds: number;
  /** How far ahead (ms) a defender projects the receiver, scaled by `anticipationWeight`. */
  lookaheadMs: number;
  /**
   * Matching defenders to receivers: extra cost, in yards of lateral distance,
   * of a defender role covering a receiver role (corners take receivers,
   * linebackers take backs and tight ends).
   */
  rolePenalty: Record<DefenseRole, Record<ReceiverRole, number>>;
}

/** Who rushes the passer. */
export interface RushRules {
  /** Roles that always rush. */
  roles: DefenseRole[];
  /** Linebackers (nearest the ball first) who also rush: a blitz. */
  blitzers: number;
}

/** How defenders re-align when the offense shifts or motions pre-snap. */
export interface RealignRules {
  enabled: boolean;
  /** Fraction (0–1) of a receiver's lateral movement a matched defender mirrors. */
  followFraction: number;
  /** Largest lateral shift from the original alignment, in yards. */
  maxShiftYds: number;
}

/**
 * Reacting to a throw. Underneath defenders read the QB and jump quick throws
 * near them; deep defenders see it later but cover more ground.
 */
export interface BallBreak {
  /** How late an underneath defender sees the ball thrown, in ms. */
  underneathReactMs: number;
  /** Underneath defenders break on a ball landing within this many yards. */
  underneathRangeYds: number;
  /** How late a deep defender sees the ball thrown, in ms. */
  deepReactMs: number;
  /** Deep defenders break on a ball landing within this many yards. */
  deepRangeYds: number;
  /** Breaking on the ball he comes to balance at the spot (true) instead of running through it (and past the catch). */
  arrive: boolean;
}

/** Showing one coverage pre-snap and playing another. */
export interface DisguiseRules {
  /** Chance per play that the pre-snap look is a different coverage. */
  rate: number;
  /** Speed multiplier while rotating out of the look into the real coverage. */
  rotationSpeed: number;
  /** How long after the snap the rotation lasts, in ms. */
  rotationMs: number;
  /**
   * The tell: in a disguise, the defender with the furthest to rotate cheats
   * this fraction (0–1) of the way toward his real spot pre-snap. 0 = no tell.
   */
  tell: number;
}

/**
 * Pattern matching underneath (every zone coverage's underneath defenders). Real underneath zones don't each guard a
 * patch of grass: they share out the receivers who come into their areas, wall them at their own depth, carry a
 * crosser until a teammate can take him and hand him off, slide with the passer's launch point, and break on the throw.
 */
export interface ZoneMatchRules {
  /** Off = each underneath defender plays the man nearest his landmark on his own (the old rule). */
  enabled: boolean;
  /**
   * Before the throw an underneath defender plays no shallower than this many yards short of his landmark: he walls a
   * shallow route at his depth and rallies when the ball is thrown, instead of running downhill at it and opening the
   * void behind him.
   */
  floorYds: number;
  /**
   * Sinking: he walls a receiver this many seconds of the receiver's upfield speed deeper than the man is, so he's
   * already gaining depth when a vertical stem reaches him (a defender standing still gets run past and has to turn).
   */
  sinkS: number;
  /**
   * Sharing out: each receiver within `zone.radiusYds` of a landmark costs his distance to it, and the pairs are taken
   * cheapest first, one receiver per defender. A receiver deeper than the landmark counts this share of his depth past
   * it: a route behind the defender is the bigger threat (the dig behind two drags).
   */
  behindWeight: number;
  /** Receivers are measured where they'll be this many seconds ahead on their line: a crosser belongs to the defender he's running at, not the one he's leaving. */
  leadS: number;
  /**
   * Hook and curl defenders wall the route coming in behind them before a drag running under them: a receiver more
   * than `shallowYds` shallower than the landmark costs `shallowPenaltyYds` more, so the dig takes the defender and the
   * drag is handed on (or rallied on when it's caught).
   */
  shallowYds: number;
  shallowPenaltyYds: number;
  /**
   * Carry and hand off: a defender may keep a receiver up to this many yards past `zone.radiusYds` from his landmark,
   * at `handoffYds` of extra cost, so a free teammate who's nearer takes him (the hand-off) and nobody lets a crosser
   * go before someone has him (the carry).
   */
  carryYds: number;
  handoffYds: number;
  /** Launch point: underneath landmarks slide this share of the passer's move across the field since the snap (a boot drags the zones with him). */
  launchShift: number;
  /** The slide stops at this many yards. */
  maxLaunchShiftYds: number;
  /**
   * Deep zones: among the receivers in his area, a deep defender takes the one nearest his landmark less this many
   * seconds of the man's upfield speed: the man still running vertical (a seam) is the threat, not one breaking off
   * flat under him (a dig the underneath zones have). 0 = nearest only.
   */
  deepVerticalS: number;
  /**
   * A receiver (by where he's headed, `leadS` on) more than this many yards behind the line isn't in the pattern yet
   * (a back at the mesh): nobody matches him. Without it, the hook defenders shaded to the back on every run.
   */
  backfieldYds: number;
}

/**
 * Contain against a passer on the move (boots, rollouts). The edge rushers keep outside leverage: when the passer
 * leaves the pocket toward one, his block gives way (a tackle can't stay square to a man running with the QB) and he
 * forces the passer, while the far edge chases from behind. Free rushers take an angle on a moving passer.
 */
export interface ContainRules {
  enabled: boolean;
  /** The passer is out of the pocket once he's this far across from the ball's spot, in yards. */
  pocketYds: number;
  /** An engaged edge rusher (the widest on his side) on the side the passer has left the pocket to adds this chance per second to shed his block. */
  edgeShedPerS: number;
  /** The edge rusher on the far side (the passer has gone away from him) adds this chance per second: the chase. */
  chaseShedPerS: number;
  /** Free rushers aim where a moving passer will be (the pursuit angle, `pursuitLead`) instead of where he is. */
  leadPasser: boolean;
}

export interface DefensePolicyConfig {
  /** Registered DefensePolicy name. */
  policy: string;
  coverage: CoverageType;
  zone: ZoneGeometry;
  /** Latency between the offense moving and a defender reacting, in ms. */
  reactionDelayMs: number;
  /** Multiplier on defender max speed (0–1+). */
  speedMultiplier: number;
  /** Weight (0–1) on where a receiver is going vs. where it is (beyond reckoning him forward over the reaction delay). */
  anticipationWeight: number;
  /**
   * Covering a receiver: a defender runs with him (the velocity he saw) and
   * closes on his spot (cushion, leverage) at this many yd/s per yard off it.
   */
  trackGainPerS: number;
  realign: RealignRules;
  man: ManTechnique;
  ballBreak: BallBreak;
  /**
   * At the catch point each engine-run defender in reach of a thrown ball (not a lateral) makes a call (decision
   * `catchPoint`, config/learning.ts): play the ball (as every defender did: his contest as it is, a won ball a pick
   * `resolution.interceptChance` of the time) or play the man (through the receiver's hands: `manBonus` on his contest
   * score, but a won ball is a pick only `manInterceptChance` of the time, else knocked away). Log-weights:
   * `modelWeight` for the ball, `manPrior` for the man, plus `leanPerEpa` per point of each option's shrunk edge in his
   * record (`priorTries`; a defender's record earns the snap's EPA negated), held to ±`maxShift`; a seeded roll each.
   * Playing the man a little with no record is what lets a record learn whether it pays. `enabled: false`: everyone
   * plays the ball, no roll.
   */
  catchPoint: LearnPrior & { modelWeight: number; manPrior: number; leanPerEpa: number; maxShift: number; manBonus: number; manInterceptChance: number };
  /** After a catch: 0 = chase the carrier where he is, 1 = full intercept angle on where he's going. */
  pursuitLead: number;
  /** Solving the intercept angle: refinement passes, and the speed floor (yd/s) that keeps a standing defender's estimate finite. */
  pursuit: { iterations: number; minSpeed: number; leverage: LeverageConfig };
  /** Breaking down before contact (`BreakdownConfig`). */
  breakdown: BreakdownConfig;
  /** Drills: once the ball is carried, a defender further than this from the carrier (yards) holds his depth and mirrors him across the field (his lane); null = everyone chases. */
  pursuitRangeYds: number | null;
  disguise: DisguiseRules;
  rush: RushRules;
  /**
   * The red zone: the end line takes the deep field away, so the defense plays shallower. With less than `roomYds`
   * from the LOS to the end line, every alignment depth past the line (linebackers, corners, safeties) and every zone
   * landmark is scaled by room / `roomYds`, never below `minScale`. (A defense that kept its midfield depths at the 5
   * would stand its deep zones on the end line and leave the goal line empty.)
   */
  compress: { roomYds: number; minScale: number };
  /** Pattern matching underneath (see `ZoneMatchRules`). */
  match: ZoneMatchRules;
  /** Contain against a passer on the move (see `ContainRules`). */
  contain: ContainRules;
  /** Defenders in coverage plant and drive on a reversal (`sim.plant`) until the ball is caught. Off = they curve round at their turn rate (the old rule). */
  plant: boolean;
  /**
   * The same for a defender with a job on a run (his gap, the edge, the alley), and for everyone chasing the man with the ball. Off, only the
   * runner and men in coverage plant: a linebacker who stepped the wrong way curves round, most of a second and yards off his line. A defender
   * a person steers keeps his own turning.
   */
  plantRun: boolean;
  /** What each call plays: its shell and techniques (`CallTechniques`). */
  calls: Record<CoverageType, CallTechniques>;
  trap: TrapRules;
  runBlitz: RunBlitzRules;
  shade: ShadeRules;
  /** The coach's jobs for named defenders (`Duty`). `{}` = none (the default). */
  duties: Record<string, Duty>;
  /** The areas a `cover` duty can name (football's: the deep thirds and the hooks and flats). */
  areas: Record<string, DefenseArea>;
  tampa: TampaRules;
  poach: PoachRules;
}

const shell = (s: Shell, t: Partial<Omit<CallTechniques, 'shell'>> = {}): CallTechniques => ({ shell: s, trap: false, runBlitz: false, tampa: false, poach: false, rules: {}, ...t });

/**
 * Tampa: Cover 2 with the Mike in the deep middle (`tampa`), the halves at 12 yards from the sideline instead of 16
 * (the Mike has the seams, so they can get to a go route on the sideline) and the four under playing the sink's rules
 * (walling the digs). Measured in `test/realism/matrix.tune.ts`: it takes away the sideline go and dagger concepts that
 * ran the 32-team league from 26 to 74 points a team (#94's run), and loses to the boot's hitch and flat and to smash.
 *
 * The calls: each shell as itself, and the counter calls on top of Cover 1 and Cover 2. Sink: the five underneath
 * zones drop to 8 yards (`underneathDepthYds`, was 6), each plays a smaller area (`radiusYds` 6) and drops to his spot
 * instead of carrying a crosser (`match.carryYds` 0), and walls the route behind him before anything under him
 * (`shallowPenaltyYds` 10: a drag is left to run). Measured in `test/realism/matrix.tune.ts`: it takes the dig-and-drag
 * drop-backs away (the adaptive league's leaders), and loses to the quick game underneath it (curl-flat, stick).
 */
export const DEFAULT_CALLS: Record<CoverageType, CallTechniques> = {
  zone: shell('zone'),
  cover3: shell('cover3'),
  man: shell('man'),
  hybrid: shell('hybrid'),
  cover1: shell('cover1'),
  quarters: shell('quarters'),
  sink: shell('zone', { rules: { defense: { zone: { underneathDepthYds: 8, radiusYds: 6 }, match: { carryYds: 0, shallowPenaltyYds: 10 } } } }),
  trap: shell('zone', { trap: true }),
  runBlitz: shell('cover1', { runBlitz: true, rules: { run: { lbReadMs: 0, fit: { fillYds: -0.5 }, penetration: { chance: 0.15 } } } }),
  tampa: shell('zone', { tampa: true, rules: { defense: { zone: { underneathDepthYds: 8, radiusYds: 6, deepSidelineMarginYds: 12 }, match: { carryYds: 0, shallowPenaltyYds: 10 } } } }),
  // Poach: quarters whose safeties rob the dig (`PoachRules`). Measured with franchise lineups: the dig under the slide
  // (hartford_redtails.2030.2, #97's leader) goes from +0.13 against quarters and −0.13 against its best answer (sink)
  // to −0.50 against the poach.
  poach: shell('quarters', { poach: true }),
};

/** The call's shell and techniques (an unknown call plays as zone). */
export const techniquesOf = (config: { defense: Pick<DefensePolicyConfig, 'calls'> }, cov: CoverageType): CallTechniques => config.defense.calls[cov] ?? shell('zone');

export const DEFAULT_DEFENSE: DefensePolicyConfig = {
  policy: 'coverage',
  coverage: 'zone',
  // deepSidelineMarginYds 16 (was 13): deep halves 13 yards in from the sideline left a 20-yard seam between the
  // safeties that the dig-and-seam concepts lived in (test/realism/plays.ts).
  // deepLane + deepBailS 1.2 (was 0.6): with a 2D circle round the landmark and a 0.6 s bail, a deep half stood on his
  // landmark until an outside vertical was nearly level with him and was run past: the adaptive league's seam-corner-wheel
  // mesh gained 27 yards a snap against `zone` (test/realism/plays.ts WHEEL, POST_OUT).
  // deepCarry: Cover 3's and quarters' corners carry the outside go (they split it with a seam 20 yards inside).
  zone: { underneathDepthYds: 6, deepDepthYds: 15, sidelineMarginYds: 8, radiusYds: 8, deepSidelineMarginYds: 16, thirdsSidelineMarginYds: 9, deepRadiusYds: 14, deepCushionYds: 3, deepBailS: 1.2, underneathCushionYds: 0, carryYds: 6, leverageYds: 1, deepLane: true, laneVerticalRatio: 1.5, deepCarry: true, deepCarryMinDeep: 3, deepCarryLeverageYds: 1 },
  reactionDelayMs: 400,
  speedMultiplier: 1,
  anticipationWeight: 0,
  trackGainPerS: 2,
  realign: { enabled: true, followFraction: 0.8, maxShiftYds: 10 },
  man: {
    cushionYds: 1.5,
    maxCushionYds: 7,
    leverageYds: 1,
    lookaheadMs: 400,
    rolePenalty: {
      DEF: { WR: 0, TE: 0, RB: 0 },
      CB: { WR: 0, TE: 8, RB: 10 },
      S: { WR: 4, TE: 2, RB: 6 },
      LB: { WR: 12, TE: 0, RB: 0 },
      DL: { WR: 40, TE: 30, RB: 30 },
    },
  },
  pursuitLead: 1,
  pursuit: { iterations: 3, minSpeed: 1, leverage: { strength: 0, lateralShare: 0.03, deepYds: 0.1 } },
  breakdown: { strength: 0, rangeYds: 5, slowShare: 0.2, squareShare: 1, mirrorS: 0.3 },
  pursuitRangeYds: null,
  ballBreak: { underneathReactMs: 150, underneathRangeYds: 9, deepReactMs: 350, deepRangeYds: 20, arrive: true },
  // 3 vs 0: with no record 95% play the ball (as all did), 5% the man. The man's 0.15 is half again his odds at
  // the contest's temperature (0.3); he never picks it.
  catchPoint: { enabled: true, priorTries: 12, modelWeight: 3, manPrior: 0, leanPerEpa: 4, maxShift: 2.5, manBonus: 0.15, manInterceptChance: 0 },
  disguise: { rate: 0, rotationSpeed: 1, rotationMs: 1000, tell: 0.4 },
  rush: { roles: ['DL'], blitzers: 0 },
  compress: { roomYds: 30, minScale: 0.4 },
  match: { enabled: true, floorYds: 0, sinkS: 0.5, behindWeight: 0.5, leadS: 0.6, shallowYds: 3, shallowPenaltyYds: 4, carryYds: 6, handoffYds: 3, launchShift: 0.5, maxLaunchShiftYds: 5, deepVerticalS: 1, backfieldYds: 1 },
  plant: true,
  plantRun: false,
  contain: { enabled: true, pocketYds: 4, edgeShedPerS: 1.5, chaseShedPerS: 0.5, leadPasser: true },
  calls: DEFAULT_CALLS,
  trap: { depthYds: 3, carryYds: 3, reactMs: 80, rangeYds: 12 },
  runBlitz: { boxDepthYds: 4, boxOffsetYds: 3, biteMs: 700, biteDepthYds: 2, extraRushers: 0 },
  shade: { yds: 0, maxYds: 3 },
  duties: {},
  areas: {
    deepLeft: { x: -17, y: 15, deep: true },
    deepMiddle: { x: 0, y: 15, deep: true },
    deepRight: { x: 17, y: 15, deep: true },
    hookLeft: { x: -8, y: 6, deep: false },
    hookMiddle: { x: 0, y: 6, deep: false },
    hookRight: { x: 8, y: 6, deep: false },
    flatLeft: { x: -20, y: 3, deep: false },
    flatRight: { x: 20, y: 3, deep: false },
  },
  tampa: { depthYds: 14 },
  poach: { depthYds: 12, minDepthYds: 5, maxDepthYds: 15, acrossRatio: 1, leadS: 0.4, cushionYds: 0.5, windowYds: 5, reactMs: 150 },
};

/**
 * Leverage pursuit (J, 2026-12-06, a UAT knob: "realistic defense"): once the ball is carried (a catch or a handoff),
 * a pursuer gives up `strength` × `lateralShare` of his intercept point's lead across the field (he doesn't overrun
 * the carrier's line, so a cutback meets him or the next man) and aims `strength` × `deepYds` further downfield (an
 * inside-out angle between the carrier and the goal). `strength` 0 (the default) is the old aim exactly.
 */
export interface LeverageConfig {
  strength: number;
  /** Share of the across-field lead given up at strength 1 (held to 1). */
  lateralShare: number;
  /** Yards further downfield (toward the goal the offense attacks) at strength 1. */
  deepYds: number;
}

/**
 * Breaking down (J, 2026-12-06, a UAT knob): an engine-run defender closing on the ball carrier from in front or the
 * side (not chasing from behind) within `rangeYds` slows and squares up, so he arrives under control. At distance
 * r the closeness is k = 1 − r / `rangeYds`; his asked speed × (1 − min(0.9, `strength` × `slowShare` × k)) and his aim
 * moves from his pursuit point by min(1, `strength` × `squareShare` × k) onto his own depth on the carrier's line
 * `mirrorS` ahead (he stops closing and mirrors him: square, the front angle of `yac.tackleAngle`, under control). Not a man in a block or the trenches, not a person's defender.
 * `strength` 0 (the default) changes nothing.
 */
export interface BreakdownConfig {
  strength: number;
  rangeYds: number;
  slowShare: number;
  squareShare: number;
  /** How far ahead (s) on the carrier's run across the field he mirrors to. */
  mirrorS: number;
}
