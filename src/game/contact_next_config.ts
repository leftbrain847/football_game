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
};
