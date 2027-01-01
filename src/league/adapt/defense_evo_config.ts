/**
 * Every rate at which defenses change from season to season (./defense_evo.ts), in one place: how many ideas a staff
 * tries, how much practice they get, what is kept, copied and dropped, and how fast film moves its calls. The defense's
 * side of `AdaptConfig`'s `invent`, `copy`, `book` and `caller.adaptive`, and starts at the offense's numbers.
 */
/** The decision its film is kept under (`Tape.decisions`, ./defense_evo.ts `evoKey`). */
export const EVO_DECISION = 'evo';

export interface DefenseEvoConfig {
  /** Off: no staff has a book of defenses, nothing is drawn, filmed or practiced, and the league is as it was. */
  enabled: boolean;
  invent: {
    /** Ideas a staff with curiosity 1 tries in an offseason. */
    maxIdeas: number;
    /** The most one staff practices in an offseason, whatever its curiosity. */
    maxTried: number;
    /** Extra ideas (multiplier) after a rule change. */
    ruleChangeBoost: number;
    /** Practice snaps an idea gets, each beside its parent on the same snap. */
    snaps: number;
    /** Share of those snaps against the kind of play that hurt it there; the rest against all it faced there. */
    aimedShare: number;
    /**
     * How far practice is doubted: its result counts as much as this many snaps of no difference (measured: 14 to 23% of what 32 snaps
     * show is there; docs/decisions/defenses_evolve.md).
     */
    doubtSnaps: number;
    /** Kept when it gives up this much less than its parent (EPA a snap). */
    keepMargin: number;
    /**
     * A second look for one that clears that: this many fresh snaps (0: none), all against what this defense faced in the situation, as it would
     * meet them. They alone say what it is worth: kept when it gives up `keepMargin` less on them and by `errors` standard errors, and
     * believed as far as `doubtSnaps` says.
     */
    /**
     * What an idea has to beat: the defense it came from, or `best`, what this staff thinks is its best for that situation with those men
     * out there. (Beating a poor parent mostly means calling another coverage, which the staff could have done already.)
     */
    yardstick: 'parent' | 'best';
    confirm: { snaps: number; keepMargin: number; errors: number; doubtSnaps: number };
    /** After `snaps` of them, one more than `margin` short of the bar is dropped (0: no quick cut). */
    screen: { snaps: number; margin: number };
  };
  mutate: {
    /** Chance an idea crosses two defenses (one's front and rush with the other's coverage), else it edits one. */
    crossChance: number;
    /** Edits to one idea: 1 up to this many. */
    maxEdits: number;
    /** Share of a book, the best first, ideas are drawn from (never fewer than `minParents`). */
    parentShare: number;
    minParents: number;
    /** How often each kind of edit is drawn (any scale). */
    weights: { coverage: number; blitz: number; zone: number; man: number; fit: number };
    /** A moved man goes up to this far from where he stood (yards). */
    moveYds: { across: number; depth: number };
  };
  copy: {
    /** Film a defense needs before anyone copies it: this share of the season's snaps (at least `minProof`). */
    proofShare: number;
    minProof: number;
    /** It must beat the staff's own middle defense by this much (EPA a snap). */
    margin: number;
    /** Most a staff copies in one offseason. */
    max: number;
  };
  book: {
    /** How much of the starting defenses each staff starts with (at least two a package). */
    startShare: number;
    /** Most defenses a staff holds; the worst on film go first. */
    max: number;
    /** The last this many for a package are never dropped. */
    keepPackage: number;
  };
  call: {
    /** Share of calls that come out of the book before film says anything; the rest are the coordinator's, as they were. */
    share: number;
    /** How often a starting defense is called in a situation it isn't meant for, beside one it is (before film). */
    offMoment: number;
    /** The book's share goes by how near its likeliest call is to the staff's own likeliest here: a staff set on a coverage no defense of its has keeps calling it. */
    byStyle: boolean;
    /** This close to the end zone (yards) is the goal line, for a defense meant for it. */
    goalLineYds: number;
    /** Snaps of film before a defense's record counts as much as where it started. */
    priorSnaps: number;
    /** The same for its record in one situation against one kind of play. */
    sitPriorSnaps: number;
    /** Snaps of a tryout (`DefenseBookEntry.tried`) before it counts as much as what film says. */
    triedPriorSnaps: number;
    /** How hard its film pulls (the chooser's `perEpa`, ./choose.ts, × the staff's trust), and the share of calls film never moves (`explore`). */
    perEpa: number;
    explore: number;
  };
}

export const DEFAULT_DEFENSE_EVO: DefenseEvoConfig = {
  enabled: false,
  invent: { maxIdeas: 4, maxTried: 24, ruleChangeBoost: 2, snaps: 32, aimedShare: 0.5, doubtSnaps: 150, keepMargin: 0.1, yardstick: 'parent', confirm: { snaps: 0, keepMargin: 0, errors: 0, doubtSnaps: 0 }, screen: { snaps: 12, margin: 0.5 } },
  mutate: { crossChance: 0.35, maxEdits: 3, parentShare: 0.5, minParents: 4, weights: { coverage: 1, blitz: 1, zone: 1, man: 1, fit: 1 }, moveYds: { across: 6, depth: 6 } },
  copy: { proofShare: 0.002, minProof: 15, margin: 0.05, max: 2 },
  book: { startShare: 0.5, max: 20, keepPackage: 2 },
  call: { share: 0.5, offMoment: 0.25, byStyle: false, goalLineYds: 3, priorSnaps: 60, sitPriorSnaps: 20, triedPriorSnaps: 60, perEpa: 10, explore: 0.08 },
};
