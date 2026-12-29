/**
 * Lane AN (Next gameplay): the drawn tackle picks from more than one clip. Numbers and switch only; off by default.
 * The screen turns it on with the Next gameplay master switch (`withNextContacts`). Presentation only.
 */
/** Blocks drawn as blocks (`src/game/block_next.ts` picks, `src/client/game/contact_blocks.ts` places). */
export interface BlocksConfig {
  /** The second man of a double team stands at least and at most this far round the defender from his front, rad (closer and the two blockers overlap). */
  helpRad: [number, number];
  /** A locked pair moving along the block's line faster than this (m/s) plays the drive; under `exitMps` it locks up again. */
  enterMps: number;
  exitMps: number;
  /** …with this much of its speed along that line (a cosine): to start driving, and to keep it. */
  enterCos: number;
  exitCos: number;
  /** A lock or drive is kept at least this long, s (no flicker). */
  holdS: number;
  /** Faster than this (m/s) no drive pair: each keeps his own gait. */
  maxMps: number;
  /** The drive's clips play between these rates. */
  rate: [number, number];
  /** A man let out of a block walks back to his sim spot this fast, over the sim's own movement (m/s). */
  backMps: number;
  /** A lock eases in no faster than this over the distance a man has to come (m/s). */
  easeInMps: number;
  /**
   * A man in a block (either of the pair, or a double team's second man) is never drawn moving more than this (m/s)
   * faster than the sim moves him: when the sim shifts one of them at once (a stiff-arm's shove, a block passed off) the
   * pair turns to its new line over a few frames. Above the ease-in's own top speed (1.5 × `easeInMps`), so only a jump is eased.
   */
  slewMps: number;
  /** A shed is drawn only off a lock at least this old, s. */
  shedMinAgeS: number;
  /** The side he goes is read this long after the shed, s, and the shed clips start this far in. */
  shedDecideS: number;
  /** The man shedding plays his half only up to here in its clip (lockout and rip, s)… */
  shedderUntilS: number;
  /** …and only while the sim has moved him no farther than this (m). */
  shedderLeashM: number;
  /** The beaten blocker is let go early once the sim has him this far (m) from where his body is. */
  blockerLeashM: number;
  /** The blocker's stagger fades into his own pick over this long, s, his root moving under his body as it does. */
  shedOutS: number;
  /** The part of 3d_engine's bk_shed clip, s, over which his steps carry his body off his root. */
  shedStepS: [number, number];
  /**
   * Pancake: only a lock the whistle ends, this old (s), driven back at least this fast (m/s)… (1.1 since 2026-12-26:
   * with Run blocking on in every game the sim drives far more locks back at the whistle, and 0.9 pancaked 7.3% of
   * run-play locks on the two seeded games, 43 in 95 run plays, against about 2.8% on the plain engine; 1.1 gives 4.9%.)
   */
  pancakeMinS: number;
  pancakeMinMps: number;
  /** …this far (yd) from the dead ball, nobody else within `pancakeClearM` of where they fall… */
  pancakeBallYds: number;
  pancakeClearM: number;
  /** …and of those, this share (a hash of the two and the sim time). */
  pancakeShare: number;
}

export const DEFAULT_BLOCKS: BlocksConfig = {
  helpRad: [0.95, 1.4],
  enterMps: 0.3,
  exitMps: 0.18,
  enterCos: 0.75,
  exitCos: 0.55,
  holdS: 0.25,
  maxMps: 2.4,
  rate: [0.15, 2],
  backMps: 2.5,
  easeInMps: 5,
  slewMps: 8,
  shedMinAgeS: 0.15,
  shedDecideS: 0.1,
  shedderUntilS: 0.47,
  shedderLeashM: 0.9,
  blockerLeashM: 2.2,
  shedOutS: 0.2,
  shedStepS: [0.3, 0.8],
  pancakeMinS: 0.4,
  pancakeMinMps: 1.1,
  pancakeBallYds: 4,
  pancakeClearM: 0.8,
  pancakeShare: 0.5,
};

/** How fast a body in a live contact may be drawn moving (world m/s): nobody slides. */
export interface StepsConfig {
  /** A tackler's lunge, from where he is to his place on the carrier; up to the second if he would be late for the hit. */
  landMps: number;
  landMaxMps: number;
  /** Back to the sim after a miss or a knock-down: this much faster than the sim moves him, within these. */
  gainMps: number;
  minMps: number;
  topMps: number;
  /** He turns to the sim's heading over about this long, s. */
  turnS: number;
  /**
   * The sim has a beaten man back in the play long before his clip is over (it only stuns him, the engine's
   * `yac.tackle.missStunMs`; his miss or fall and the get-up are drawn for a second or more), and he can tackle again
   * from wherever the sim has him. A tackle is drawn from where he is drawn, in at most `ContactTimingConfig.lungeMaxS`
   * (a longer gap is run faster), so a man drawn 2.6 m from his sim spot made the hit at 25 m/s. So from `nearFromS` (s)
   * into his contact, while the sim has him within `nearYds` (yd) of the ball carrier and not losing more than
   * `nearLosingYps` (yd/s) on him, he is let go once he is drawn `nearLeashM` (m) from his sim spot, not the full
   * `leashM`: he is up and running back (`gainMps`) before he can have him.
   */
  nearLeashM: number;
  nearFromS: number;
  nearYds: number;
  nearLosingYps: number;
}

export interface ContactNextConfig {
  enabled: boolean;
  /** A tackle whose closing speed along the line between the two is at least this (m/s) is a big hit (about the top fifth)… */
  hitMps: number;
  /** …with the tackler himself moving at least this fast (m/s): a man run into while standing delivers no hit. */
  hitMinMps: number;
  /** A free, closing defender this near the carrier (yd) joins the tackle. */
  reachYds: number;
  /** At most this many join at the tackle… */
  maxJoin: number;
  /** …at most this many land on the pile (they come down on one spot: two would lie in each other)… */
  maxPile: number;
  /** …and at most this many extra bodies in all (joiners and the pile), besides the first tackler. */
  maxExtra: number;
  /** A closing defender who would be within reach this soon after the tackle (s) falls on the pile. */
  pileS: number;
  /** …and no farther than this from him at the tackle (yd): a long chase does not dive in. */
  pileYds: number;
  /** A beaten man (broken tackle, juked) is not free for this long, ms. */
  beatenMs: number;
  /** An extra man or a dragging holder is never drawn moving faster than this over the ground (or than the carrier he hangs on, if he is faster), m/s. */
  maxMps: number;
  /** A holder the sim has this far (yd) from the carrier has been shaken off. */
  dragLeashYds: number;
  /** The dragging holder's heading turns into the pair over this long, s. */
  dragTurnS: number;
  /** The drag's clips play at the carrier's pace, between these rates. */
  dragRate: [number, number];
  /** A tackle by the man already hanging on starts both clips this far in, s: past their run-up, so nobody stands up first. */
  wrappedFromS: number;
  blocks: BlocksConfig;
  steps: StepsConfig;
  /** Both clips start this far in, s, by the carrier's clip: past the part where he is still standing (the captured fall begins from a man at rest; ours is running). */
  fromS: Partial<Record<string, number>>;
  /** After the whistle's pile has played out, for as long as the screen waits (it never waits longer for it). */
  whistle: {
    /** On with the rest on the field (`withNextWhistle`); off here, so the contacts can be read without it. */
    enabled: boolean;
    /** The top man lies this long, s; each man under him gets up this much later. */
    lieS: number;
    eachS: number;
    /** The get-up clips play at least this fast, and faster if one would take longer than `upMaxS`. */
    upRate: number;
    upMaxS: number;
    /** How long 3d_engine fades into a get-up (its action's `fade`), s. */
    fadeS: number;
    /** A man standing too close steps out of the pile's way at most this fast, world m/s. */
    clearMps: number;
    /** After a big hit, a sack or a touchdown: up to `men` teammates within `yds` (yd) celebrate, from `fromS` after the whistle, `eachS` apart. */
    cheer: { men: number; yds: number; fromS: number; eachS: number };
  };
}

export const DEFAULT_CONTACT_NEXT: ContactNextConfig = {
  enabled: false,
  hitMps: 12.5,
  hitMinMps: 2.5,
  reachYds: 1.6,
  maxJoin: 2,
  maxPile: 1,
  maxExtra: 3,
  pileS: 0.6,
  pileYds: 3,
  beatenMs: 1000,
  maxMps: 9,
  dragLeashYds: 2.5,
  dragTurnS: 0.15,
  dragRate: [0.4, 2.2],
  wrappedFromS: 0.2,
  blocks: DEFAULT_BLOCKS,
  steps: { landMps: 11, landMaxMps: 13, gainMps: 2.5, minMps: 5, topMps: 10.5, turnS: 0.15, nearLeashM: 1.2, nearFromS: 0.4, nearYds: 2.5, nearLosingYps: 1 },
  fromS: { fall_back: 0.1 },
  whistle: { enabled: false, lieS: 0.15, eachS: 0.25, upRate: 2.2, upMaxS: 1.4, fadeS: 0.15, clearMps: 2, cheer: { men: 2, yds: 9, fromS: 0.5, eachS: 0.35 } },
};
