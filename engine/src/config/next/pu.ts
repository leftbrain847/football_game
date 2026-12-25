/**
 * Pursuit (lane PU of docs/away/queue.md): once the ball is carried in the open, the free defenders play it as a team.
 * Off by default: with `enabled` false nothing here is read. The logic is `sim/next/pu_pursuit.ts`.
 *
 * Every tick each free defender gets one job: the **force** (the man who can get there first), the **squeeze** (the next,
 * from the other side), the **cutback** man (behind the flow, in case he turns back), the **last** man (nobody behind
 * him) and everyone else a **lane** further along the carrier's path.
 */
export interface NextPuConfig {
  enabled: boolean;
  /** Reading his run. */
  read: {
    /** Seeing a cut takes the usual reaction to a catch or run (`defense.ballBreak`), over 1 + this × his awareness (−1 to 1). */
    awareness: number;
    /** How much of the carrier's run since he saw him an average man allows for (1 = a perfect angle; 0 = he aims from where he saw him, too flat). */
    reckon: number;
    /** Added to `reckon` per unit of awareness (−1 to 1), held to 0–1. */
    reckonPerAwareness: number;
    /** From this near, yd, his allowance grows to all of it as he closes (0 = never). A cut still fools him: this is only how far on he puts the run he saw. */
    liveYds: number;
    /** Nobody aims further ahead than this, s (a man who can't catch him runs to cut him off there). */
    horizonS: number;
    /** A man running the wrong way gets there later: seconds per radian he must turn. */
    turnSPerRad: number;
  };
  /** The force and the squeeze. */
  team: {
    /** The force plays his own side of the carrier: this far off his line, yd. */
    forceYds: number;
    /** The squeeze comes in this far off his line, on the other side, yd. */
    squeezeYds: number;
    /** A man on the force's side counts as this much later when the squeeze is picked, s. */
    sameSideS: number;
    /** This far across the field from the carrier a man is fully on that side, yd. */
    sideYds: number;
    /** The man with a job keeps it unless another is this much sooner, s. */
    keepS: number;
  };
  /** The cutback man: free, level with the carrier or deeper, on the side the flow leaves. */
  cutback: {
    /** How fast the carrier must be moving across the field for there to be a backside, yd/s. */
    minAcrossYps: number;
    /** ...and the share of that at which the job, once given, is dropped. */
    keepShare: number;
    /** How far behind the flow he stays, yd, for a man of perfect awareness... */
    behindYds: number;
    /** ...and the share of it a man of average awareness keeps (a poor one gives it all up and chases). */
    averageShare: number;
    /** Only a man this near across the field is needed there, yd. */
    maxAcrossYds: number;
  };
  /** Everyone else. */
  lane: {
    /** The k-th man aims this much further along the carrier's path, s each. */
    laterS: number;
    /** Men who can't catch him run this far apart, yd. */
    fanYds: number;
  };
  /** The last man. */
  last: {
    /** He keeps the job until another man is this much deeper, yd. */
    keepYds: number;
    /** A teammate counts as in front of the carrier if he is no further than this behind the spot where they meet, yd. */
    levelYds: number;
    /** With another free man between him and the carrier he stays this far behind the ball's meeting point, yd. */
    overYds: number;
    /** Alone, he gives ground once the carrier is this near, yd... */
    cushionYds: number;
    /** ...at this share of his top speed... */
    retreatShare: number;
    /** ...shading this far to the side without help, yd (his help is on the other)... */
    shadeYds: number;
    /** ...while a teammate is this near the carrier, yd... */
    helpYds: number;
    /** ...until help is right on him, this near, yd, */
    arriveYds: number;
    /** or the carrier is this near, yd, */
    engageYds: number;
    /** or the goal line is this near behind him, yd. */
    goalYds: number;
  };
  /** A pass in the air (`sim/next/pu_air.ts`): a defender breaking on it who can't get there to contest it runs to where the receiver will be after the catch, so a deep ball isn't caught behind everyone. */
  air: {
    enabled: boolean;
    /** Only a throw coming down at least this far past the line, yd. */
    minDepthYds: number;
    /** A man who would still be further than this from the ball when it comes down is late: he plays the catch, not the ball. */
    contestYds: number;
    /** A receiver whose run would take him further than this from the ball has a break left: everyone plays the ball. */
    breakYds: number;
    /** The first late man stays this far goalside of the meeting spot, yd. */
    overYds: number;
  };
  /** The other side of it: how an engine-run carrier reads the chase and picks his way (`sim/next/pu_vision.ts`). A person's carrier never uses it. */
  vision: {
    enabled: boolean;
    /** He weighs straight upfield and this many ways to each side, evenly spread... */
    waysEachSide: number;
    /** ...up to this far off straight upfield, radians. */
    spreadRad: number;
    /** He takes in the defenders within this many yards, at average awareness... */
    sightYds: number;
    /** ...and this share more per unit of awareness (−1 to 1). */
    sightPerAwareness: number;
    /** Nobody meeting him for this long counts as open field, s. */
    horizonS: number;
    /** He counts a defender this much later for every radian that man must turn to meet him, s: one who has overrun him is a cutback. */
    wrongWaySPerRad: number;
    /** What it costs him to turn, yd a radian: a small gain isn't worth a cut. */
    turnYdsPerRad: number;
    /** A man behind him who gets there within this, s, will have his try whichever way he goes, so he reads the others. */
    heelS: number;
    /** What being met square in front costs him against being caught from the side, yd. */
    squareYds: number;
    /** Room he keeps from a tackler's reach, yd. */
    roomYds: number;
    /** He counts the sideline as this much nearer than it is, yd. */
    edgeYds: number;
    /** Slower than this a man has no direction to turn from, yd/s. */
    movingYps: number;
    /** Yards the open field is worth when nobody can meet him inside the horizon (all of it straight upfield, less the wider he goes). */
    freeYds: number;
  };
}

export const DEFAULT_NEXT_PU: NextPuConfig = {
  enabled: false,
  read: { awareness: 0.3, reckon: 0.8, reckonPerAwareness: 0.25, liveYds: 5, horizonS: 3, turnSPerRad: 0.18 },
  team: { forceYds: 0.4, squeezeYds: 0.8, sameSideS: 0.6, sideYds: 3, keepS: 0.5 },
  cutback: { minAcrossYps: 2.5, keepShare: 0.5, behindYds: 3, averageShare: 0.5, maxAcrossYds: 14 },
  lane: { laterS: 0.12, fanYds: 4 },
  last: { keepYds: 3, levelYds: 1, overYds: 1, cushionYds: 6, retreatShare: 0.5, shadeYds: 1, helpYds: 8, arriveYds: 2.2, engageYds: 3, goalYds: 8 },
  air: { enabled: true, minDepthYds: 12, contestYds: 1, breakYds: 4, overYds: 1 },
  vision: { enabled: true, waysEachSide: 6, spreadRad: 1.3, sightYds: 6, sightPerAwareness: 0.6, horizonS: 1.4, wrongWaySPerRad: 0.18, turnYdsPerRad: 1.6, heelS: 0.2, squareYds: 2, roomYds: 0.3, edgeYds: 1, movingYps: 1, freeYds: 2 },
};
