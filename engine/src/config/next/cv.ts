/** Zone coverage (lane CV of docs/away/queue.md). Zones that pass receivers off and break on the ball. Off by default: with `enabled` false nothing here is read. */
export interface NextCvConfig {
  enabled: boolean;
  match: ZoneMatchNext;
  eyes: ZoneEyes;
  plaster: ZonePlaster;
}

/**
 * The passer leaves the pocket (`sim/next/cv_match.ts`): the zones slide with him, then each man plasters the receiver he
 * has, however far he goes, and the nearest free man underneath closes on a passer who comes at the line. Yards.
 */
export interface ZonePlaster {
  enabled: boolean;
  /** He has left the pocket this far across from the ball. */
  pocketYds: number;
  /** ...and is back in it only this close again. */
  backInYds: number;
  /** A plastered man costs his defender this much less, so he keeps him across the field. */
  stickYds: number;
  /** How far a defender goes to take a receiver now. */
  reachYds: number;
  /** Leaving a receiver to nobody costs this now, wherever he is. */
  uncoveredYds: number;
  /** How tight: this far inside and over the receiver. */
  tightYds: number;
  /** A free man goes for the passer once the passer is this close to the line. */
  attackYds: number;
  /** A back this close to the passer is blocking for him, not a threat to catch it. */
  leadYds: number;
  /** A back behind the line faster than this (yd/s) is out for a pass, not staying in to block. */
  outYdsPerS: number;
}

/**
 * Eyes and breaks (`sim/next/cv_eyes.ts`): zone defenders read where the passer looks (the engine's: the receiver he is
 * reading; a person's: the way he moves in the pocket). Distances in yards.
 */
export interface ZoneEyes {
  /** Off (with the slot on): the zones match and never read the passer. */
  enabled: boolean;
  /** A person's stick across counts as his shoulders turning from this share of its full push. */
  shoulderShare: number;
  /** A defender starts to lean once he has seen the passer look at a receiver this long (at once for a person's shoulders), and leans all the way at `stareMs`. */
  noticeMs: number;
  /** A look this long is a stare: the nearest underneath zone jumps it. */
  stareMs: number;
  /** The most an underneath zone and a deep zone lean off their spots. */
  leanYds: number;
  deepLeanYds: number;
  /** A person's shoulders pull only the zones less than this far to the side they point to: the others are there already. */
  homeYds: number;
  /** A look at a man (or a line of throw) further off than this moves nobody. */
  leanReachYds: number;
  /** Only a defender within this of the line of the throw can jump a stare. */
  jumpReachYds: number;
  /** Seeing the throw: time to react x this, jumping the man it goes to, or fooled by a look the other way. */
  jumpFactor: number;
  fooledFactor: number;
  /** A man jumping a stare goes this long before the ball is out of the hand, on the arm coming forward. */
  jumpLeadMs: number;
  /** He is fooled when he had leaned at least this far across, away from the ball. */
  fooledYds: number;
  /** How much awareness changes the time he takes to see a throw (0.4: 40% quicker at the top of the scale). */
  breakAwareness: number;
  /** A look shorter than this, then back to the one before, is a flicker and doesn't count. */
  flickerMs: number;
}

/**
 * Zones that match (`sim/next/cv_match.ts`): the underneath zones share out the receivers together, remember who had
 * whom, run with a vertical the deep zones can't take, and move toward the nearest threat when nobody is in their area.
 * Distances in yards, times in seconds.
 */
export interface ZoneMatchNext {
  /** Receivers are matched where they'll be this far ahead on their line. */
  leadS: number;
  /** A pair's cost: this share of the receiver's distance to the defender's landmark, the rest his distance to the defender himself. */
  landmarkShare: number;
  /** The man he already has costs this much less, so two defenders don't trade a receiver back and forth: a teammate takes him when he is this much nearer. */
  stickYds: number;
  /** No defender is matched to a receiver whose cost is above this. */
  reachYds: number;
  /**
   * What leaving a receiver to nobody underneath costs: one at the zones' depth, one still in front of them (someone
   * can rally to him), and one running deep whom a deep zone has. A far receiver whose cost is above it is left.
   */
  uncoveredYds: number;
  uncoveredFrontYds: number;
  uncoveredDeepYds: number;
  /** Yards a receiver is in front of a landmark count this share (a flat or a drag is matched by where he is across). */
  frontWeight: number;
  /** A receiver still this far behind the line isn't in the pattern yet. */
  backfieldYds: number;
  /** The deep zones share out the men running deep across the field: this share of the distance is to the landmark, the rest to the defender. */
  deepLandmarkShare: number;
  /** A deep zone doesn't take a man further across than this. */
  deepReachYds: number;
  /** He shades this share of the way toward a threat near him that no deep zone has. */
  looseShade: number;
  /** A deep zone never backs up closer than this to the end line. */
  endLineYds: number;
  /** With no man, a deep zone slides toward the nearest threat by up to this much. */
  deepSlideYds: number;
  /** Running with a vertical, he stays this far under the receiver (the deep zone is over the top). */
  trailYds: number;
  /** ...and lets him go this far past where the underneath zones end: by then the throw has gone or the short routes are open. */
  carryToYds: number;
  /** With no route coming in behind him that nobody deep has, he may come down this far in front of his landmark on the man he has. */
  downYds: number;
  /** A route this far past his man, across from his spot, counts as coming in behind him. */
  behindYds: number;
  /** With nobody in his area he leaves his landmark by up to this much, toward the nearest threat's throwing lane. */
  squeezeYds: number;
  /** How far from the receiver toward the passer that throwing lane spot is (a share of the way). */
  laneShare: number;
}

export const DEFAULT_NEXT_CV: NextCvConfig = {
  enabled: false,
  match: { leadS: 0.9, landmarkShare: 0.8, stickYds: 2, reachYds: 13, uncoveredYds: 9, uncoveredFrontYds: 8, uncoveredDeepYds: 4, frontWeight: 0.3, backfieldYds: 2, deepLandmarkShare: 0.4, deepReachYds: 20, looseShade: 0.15, endLineYds: 5, deepSlideYds: 6, trailYds: 0.5, carryToYds: 8, downYds: 2, behindYds: 3, squeezeYds: 4, laneShare: 0.15 },
  eyes: { enabled: true, shoulderShare: 0.35, noticeMs: 400, stareMs: 500, leanYds: 3, deepLeanYds: 4, homeYds: 0, leanReachYds: 14, jumpReachYds: 7, jumpFactor: 0.2, fooledFactor: 2, jumpLeadMs: 150, fooledYds: 1, breakAwareness: 0.4, flickerMs: 150 },
  plaster: { enabled: true, pocketYds: 5, backInYds: 3, stickYds: 5, reachYds: 20, uncoveredYds: 20, tightYds: 1.5, attackYds: 4, leadYds: 2.5, outYdsPerS: 2 },
};
