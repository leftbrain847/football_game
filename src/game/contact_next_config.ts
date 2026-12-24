/**
 * Lane AN (Next gameplay): the drawn tackle picks from more than one clip. Numbers and switch only; off by default.
 * The screen turns it on with the Next gameplay master switch (`withNextContacts`). Presentation only.
 */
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
  /** An extra man or a dragging holder is never drawn moving faster than this over the ground (beyond the carrier's own), m/s. */
  maxMps: number;
  /** A holder the sim has this far (yd) from the carrier has been shaken off. */
  dragLeashYds: number;
  /** The dragging holder's heading turns into the pair over this long, s. */
  dragTurnS: number;
  /** The drag's clips play at the carrier's pace, between these rates. */
  dragRate: [number, number];
  /** A tackle by the man already hanging on starts both clips this far in, s: past their run-up, so nobody stands up first. */
  wrappedFromS: number;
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
  fromS: { fall_back: 0.1 },
  whistle: { enabled: false, lieS: 0.15, eachS: 0.25, upRate: 2.2, upMaxS: 1.4, fadeS: 0.15, clearMps: 2, cheer: { men: 2, yds: 9, fromS: 0.5, eachS: 0.35 } },
};
