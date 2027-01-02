/** How a driven man's block is fought (sim/minds_block.ts), and how his running is asked for. Only men driven by `mind` inputs read it. */
export interface MindsConfig {
  /** How far ahead along his way a driven man aims, yards (a direction, made a point to run at). */
  aimYds: number;
  /** An order shorter than this is standing still. */
  deadZone: number;
  /** On a pass, a driven man may block a defender who isn't rushing once he is no deeper than this past the line, yards. */
  passBlockPastLosYds: number;
  /** A driven receiver has the right of way over a man covering him only past this far beyond the line, yards: nearer, a defender may stand in his way. */
  pressYds: number;
  /** A driven receiver is cutting (`next.mn.breaks`) while his run and the way he means to go differ by more than this angle, a cosine. */
  cutCos: number;
  block: {
    /**
     * What each man's own push is worth, yards a second, when he works straight into the other: two even men both pushing
     * cancel out and the block moves as the engine's own does (`run.push`, `line.push`); one who stands is walked back at this.
     */
    pushYdsPerS: number;
    /** Nobody's push falls below this, however badly he is beaten. */
    minPushYdsPerS: number;
    /** How fast a man works across the other's body, yards a second: the rusher round him, the blocker with him. */
    acrossYdsPerS: number;
    /** …times 1 + this × his agility (rating difference from average). */
    acrossPerAgility: number;
    /** How hard the engine's own blocker slides back in front of a driven man: this × how far round him the man has got (a sine), at most his full speed across. */
    mirror: number;
    /** A defender who has the blocker behind the way he is going gets free: this much more chance a second, at most. */
    clearShedPerS: number;
  };
}

export const MINDS: MindsConfig = {
  aimYds: 6,
  deadZone: 0.05,
  passBlockPastLosYds: 1,
  pressYds: 5,
  // About 8 degrees: less is holding a line, not a cut.
  cutCos: 0.99,
  // pushYdsPerS 1: with the engine's own base push on top, a man who stands is moved at 1.35 (pass) to 1.6 (run) yd/s.
  // acrossYdsPerS 2: round an arm's length of blocker in about 1.3 s if he doesn't move with you.
  block: { pushYdsPerS: 1, minPushYdsPerS: 0.2, acrossYdsPerS: 2, acrossPerAgility: 0.5, mirror: 3, clearShedPerS: 4 },
};
