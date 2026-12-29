/** A played return's catch: what `returnSetup` puts in the play's config layer. Plain JSON. */
export interface NextKiReturnPlay {
  kind: 'punt' | 'kickoff';
  /** Where it is fielded, yards from the goal the returner attacks. */
  catchYardsToGoal: number;
  /** Across the field, yards from the left sideline. */
  catchX: number;
  /** How far the kick travelled, yards. */
  grossYds: number;
}

/** A cover man's or a blocker's start: yards downfield of the catch, and the seeded spread either way. */
export interface NextKiSpot {
  gapYds: number;
  jitterYds: number;
}

/** How the cover men run it down, by kind of kick. */
export interface NextKiPursuit {
  /** Top speed as a share of the man's own. */
  speedShare: number;
  /** A man ahead of the ball inside `controlYds` comes under control: × `controlShare` of that. */
  controlYds: number;
  controlShare: number;
}

/** A man on a kicking or returning unit, by the position he plays (the last man back is the kicker or punter himself). */
export type NextKiMan = 'CB' | 'S' | 'LB' | 'WR' | 'RB' | 'TE' | 'K' | 'P';

/** Who is on the field for one kind of kick, in the order the return lines them up: the cover (the two outside men, the rest left to right, the kicker), and the ten who block. */
export interface NextKiUnit { cover: NextKiMan[]; blockers: NextKiMan[] }

/** Played punt and kickoff returns (`sim/next/ki_return.ts`). Read only with `enabled` on and `play` set. */
export interface NextKiReturnsConfig {
  /** The return to line up. Null (default): every play is a scrimmage play. `returnSetup` sets it in its layer. */
  play: NextKiReturnPlay | null;
  /** This punt's return is played as its own snap: `punt` stops where it is fielded (the ball there, no return yards). */
  fielded: boolean;
  /** The formation role the returner plays with (speed, body): a receiver role. */
  returnerRole: 'RB' | 'WR';
  /**
   * The units by real position, read with `run.bodies` on (J, 2026-12-28): each man plays with his own position's legs,
   * and a league fills them with second-string men (src/franchise/bridge.ts). Off, eight of the ten cover men are linebackers.
   */
  units: Record<'punt' | 'kickoff', NextKiUnit>;
  punt: {
    pursuit: NextKiPursuit;
    /** Fielding it: the returner runs at `factor` of his speed for the first `ms` (the engine's carry slow). */
    gather: { ms: number; factor: number };
    /** Chance a gunner beats his jammer clean, and each man in the middle slips the wall: he can't be blocked for `freeMs`. */
    gunnerFreeChance: number;
    coreFreeChance: number;
    freeMs: number;
    /** Wave one, the first man down: one gunner (a seeded side) this far off at the catch, coming at him from `angleYds` across. */
    lead: { gapYds: number; jitterYds: number; angleYds: number };
    /** Now and then (this chance) he is right there as it comes down: unblocked, this far off (the 0 to 3 yard return). */
    onHim: { chance: number; gapYds: number };
    /** The other gunner arrives this much behind him, yards. */
    trailYds: number;
    /** Wave two: this many of the eight in the middle (the lanes nearest the ball), this far off; the rest are wave three. */
    second: { men: number; gapYds: number };
    third: { gapYds: number };
    /**
     * The punt itself moves waves two and three: each yard of gross past `grossYds` leaves them `perGrossYd` further off,
     * and seeded hang (either way, up to `hangJitterS` seconds) brings them `hangYdsPerS` closer for each second of it.
     */
    grossYds: number;
    perGrossYd: number;
    hangJitterS: number;
    hangYdsPerS: number;
    /** How long a punt's block holds, ms (kickoffs: `block.durationMs`). */
    blockMs: number;
    /** The punter, last man back: this far behind the line he kicked from. */
    safetyBehindYds: number;
    /** Seeded either way on how far off each man is… and, much less, on his lane across the field. */
    jitterYds: number;
    laneJitterYds: number;
    /** Two blockers on the gunners (this far in front of them), the other eight spread across at a share of wave two's gap. */
    jammerYds: number;
    wallShare: NextKiSpot;
  };
  kickoff: {
    pursuit: NextKiPursuit;
    /** Where the engine's kickoff is fielded (`returnKick`): yards to the goal, and the spread either way. */
    catchYardsToGoal: number;
    catchJitterYds: number;
    grossYds: number;
    /** Ten cover men abreast, this far from the catch when he fields it. */
    cover: NextKiSpot;
    /** Seeded either way on each kick: the whole cover arrives sooner or later, yards. */
    hangJitterYds: number;
    /** Chance each cover man slips the wall (unblockable for `freeMs`). */
    freeChance: number;
    freeMs: number;
    /** The kicker, behind them. */
    safetyBehindYds: number;
    /** The front wall (this share of the cover's gap) and the wedge (yards ahead of the returner). */
    frontShare: NextKiSpot;
    frontMen: number;
    wedge: NextKiSpot;
  };
  /** A punt comes down this far either way of the spot it was snapped from, yards. */
  catchSpreadXYds: number;
  cover: {
    /** Outer lanes this far inside the sidelines, yards. */
    laneMarginYds: number;
    /** The deep men's speed, and any man's once the runner is past him, as a share of his own (a kick's `pursuit` slows only the men still coming). */
    deepSpeedShare: number;
    /** Speed at the catch, as a share of his pursuit speed. */
    startSpeedShare: number;
    /** Inside this many yards of the ball (or level with it) a man leaves his lane and runs him down. */
    convergeYds: number;
    /** Lanes start to close on the ball this many yards before that. */
    squeezeYds: number;
    /** How much of the way to the ball a lane closes at that point (0 = holds it, 1 = right at him). */
    squeezeShare: number;
    /** The last man back (the kicker) stays this far beyond the ball until the runner is within `safetyBreakYds`… */
    safetyDepthYds: number;
    safetyBreakYds: number;
    /** …then closes under control at this share of his speed, square to him; behind the runner, flat out. */
    safetyCloseShare: number;
    /** A second man hangs back the same way, this far beyond the ball, breaking at his own range; 0 depth = nobody. */
    holdDepthYds: number;
    holdBreakYds: number;
  };
  block: {
    /** How long a block holds, and how long a man who shed one can't be blocked again, ms. */
    durationMs: number;
    cooldownMs: number;
    /** Speed shares while locked up. */
    defenderSlow: number;
    blockerSlow: number;
    /** A blocked man's arm tackle on a runner going by: his tackle chance × this. */
    armTackleFactor: number;
    /**
     * No block in the back (a foul in football): a blocker takes a man only from the runner's side of him, by the run
     * game's own rule (`next.ru.stalk.minLeverage`), and leaves the men the runner has passed. Off: any man in reach is
     * blocked from any side, so the chasers behind a long return are held up again and again.
     */
    noneInTheBack: boolean;
    /** A blocker gets in front of his man, this far toward the ball, yards. */
    leadYds: number;
    /** He stays at least this far ahead of the ball (he leads the runner, not waits for him to go by)… */
    minAheadYds: number;
    /** …and waits for him no further than this ahead, yards. */
    cushionYds: number;
    /** A man further from the ball than this isn't gone after yet: his blocker stays across from him at the cushion, yards. */
    readYds: number;
    /** A blocker set on his spot keeps edging upfield at this speed, so he faces the men coming, yd/s. */
    setSpeed: number;
    /** A man this far behind the ball is past blocking, yards. */
    behindYds: number;
    /** A kickoff's wall: this many men stay abreast ahead of the returner, this far in front and apart, and take whoever comes within `takeYds` of their spot. */
    wall: { men: number; aheadYds: number; spacingYds: number; takeYds: number };
    /** A blocker with nobody to take runs this far ahead of the ball, fanned this far apart, yards. */
    escortAheadYds: number;
    escortSpreadYds: number;
  };
  /** The whistle at most this long after the catch, ms. */
  maxMs: number;
}

export const DEFAULT_NEXT_KI_RETURNS: NextKiReturnsConfig = {
  play: null,
  fielded: false,
  returnerRole: 'RB',
  units: {
    kickoff: { cover: ['CB', 'CB', 'S', 'LB', 'WR', 'LB', 'RB', 'LB', 'TE', 'S', 'K'], blockers: ['WR', 'LB', 'LB', 'TE', 'LB', 'LB', 'S', 'TE', 'RB', 'WR'] },
    punt: { cover: ['CB', 'WR', 'S', 'LB', 'TE', 'LB', 'RB', 'LB', 'TE', 'S', 'P'], blockers: ['CB', 'CB', 'S', 'LB', 'WR', 'LB', 'TE', 'LB', 'RB', 'S'] },
  },
  punt: {
    pursuit: { speedShare: 0.9, controlYds: 10, controlShare: 0.7 },
    gather: { ms: 450, factor: 0.5 },
    gunnerFreeChance: 0.2,
    coreFreeChance: 0.2,
    freeMs: 2500,
    lead: { gapYds: 9, jitterYds: 3, angleYds: 5 },
    onHim: { chance: 0, gapYds: 4 },
    trailYds: 7,
    second: { men: 4, gapYds: 17 },
    third: { gapYds: 27 },
    grossYds: 46,
    perGrossYd: 0.3,
    hangJitterS: 0.7,
    hangYdsPerS: 7,
    blockMs: 900,
    safetyBehindYds: 6,
    jitterYds: 3,
    laneJitterYds: 1.2,
    jammerYds: 2,
    wallShare: { gapYds: 0.65, jitterYds: 0.15 },
  },
  kickoff: {
    pursuit: { speedShare: 1, controlYds: 10, controlShare: 1 },
    catchYardsToGoal: 98,
    catchJitterYds: 3,
    grossYds: 63,
    cover: { gapYds: 50, jitterYds: 3 },
    hangJitterYds: 12,
    freeChance: 0.18,
    freeMs: 3000,
    safetyBehindYds: 14,
    frontShare: { gapYds: 0.45, jitterYds: 0.1 },
    frontMen: 7,
    wedge: { gapYds: 8, jitterYds: 2 },
  },
  catchSpreadXYds: 14,
  cover: { laneMarginYds: 4, deepSpeedShare: 1, startSpeedShare: 0.8, convergeYds: 14, squeezeYds: 14, squeezeShare: 0.75, safetyDepthYds: 20, safetyBreakYds: 30, safetyCloseShare: 1, holdDepthYds: 12, holdBreakYds: 20 },
  block: { noneInTheBack: false, durationMs: 900, cooldownMs: 1200, defenderSlow: 0.3, blockerSlow: 0.3, armTackleFactor: 0.15, leadYds: 1.2, minAheadYds: 5, cushionYds: 14, readYds: 20, setSpeed: 0.6, behindYds: 3, wall: { men: 4, aheadYds: 7, spacingYds: 2.6, takeYds: 7 }, escortAheadYds: 5, escortSpreadYds: 4 },
  maxMs: 25000,
};

/** How a kick was struck: what the meter gives and the play log keeps (`next.ki.press`). */
export interface KickPress {
  /** Leg on it: 1 is a full, clean swing; under it is short, over it is overkicked. */
  power: number;
  /** Where he aimed, from -1 (as far left as the meter goes) to 1 (right). 0 is straight on. */
  aim: number;
}

export interface KickMeterConfig {
  /**
   * The press that changes nothing: this far off in power (share of a full swing) and this far off line (yards at the
   * posts), the kick has the engine's own odds. Off line counts the
   * wind: in a crosswind that means aimed off for it. A guess at an ordinary thumb, not a measurement.
   */
  evenPower: number;
  evenAimYds: number;
  /** Field goals and tries. */
  place: {
    /** `aim` 1 points this far wide of the middle, at the posts, in yards. */
    aimYds: number;
    /** Log-odds a perfect strike adds; the same comes off at twice the even press's squared miss, and so on down. */
    gain: number;
    /** The share of the miss that is power (the rest is aim). */
    powerShare: number;
    /** Aimed further off than this (yards at the posts), each further yard takes this off the log-odds: past the post is a miss. */
    edgeYds: number;
    edgeGain: number;
    /** The least the strike can leave of the log-odds: a kick aimed well wide always misses. */
    minShift: number;
  };
  punt: {
    /** `aim` 1 points at a landing this far from the middle of the field, in yards. */
    aimYds: number;
    /** Never less than this share of a full punt (a shank). */
    minShare: number;
    /** A punt coming down this near a sideline is hemmed in: its return goes only `hemmedShare` as far. */
    hemYds: number;
    hemmedShare: number;
  };
  /** How far a crosswind takes a kick off line: this share of its speed across, for the time the ball is up. */
  driftShare: number;
}

/** Kicking (lane KI of docs/away/queue.md). A kick meter, and kicks you can see. Off by default: with `enabled` false nothing here is read. */
export interface NextKiConfig {
  enabled: boolean;
  /** The strike of this one kick (yours, from the meter); null: the engine kicks it, as ever. */
  press: KickPress | null;
  meter: KickMeterConfig;
  /** Kickoffs on the game screen: this share are run back, the rest are touchbacks. */
  kickoffs: { returnChance: number };
  /** This one kickoff is an onside kick (yours, or a trailing team's late); false: deep, as ever. */
  onside: boolean;
  onsideKick: {
    /** The kicking team gets it back this often. Pro teams: 8.7% from 2018 to 2023, 6% in 2024 (CBS Sports, Bleacher Report). */
    recoverChance: number;
    /** Kicked from this far up the field, and it goes this far, at least and at most, in yards. */
    fromYds: number;
    goesYds: [number, number];
    /** A team with no person kicks one when it trails with this long or less left in the last quarter, in seconds, by no more than this. */
    aiSeconds: number;
    aiTrailingBy: number;
  };
  /** Played punt and kickoff returns. */
  returns: NextKiReturnsConfig;
}

export const DEFAULT_NEXT_KI: NextKiConfig = {
  enabled: false,
  press: null,
  kickoffs: { returnChance: 0.6 },
  onside: false,
  onsideKick: { recoverChance: 0.09, fromYds: 35, goesYds: [10, 16], aiSeconds: 120, aiTrailingBy: 16 },
  meter: {
    evenPower: 0.07,
    evenAimYds: 1.2,
    place: { aimYds: 12, gain: 0.7, powerShare: 0.4, edgeYds: 2.4, edgeGain: 4, minShift: -14 },
    punt: { aimYds: 32, minShare: 0.2, hemYds: 9, hemmedShare: 0.5 },
    driftShare: 0.15,
  },
  returns: DEFAULT_NEXT_KI_RETURNS,
};
