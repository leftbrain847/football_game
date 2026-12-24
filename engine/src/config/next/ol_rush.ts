import type { RatingKey } from '../ratings';

/**
 * A rush with a plan (`sim/next/ol_rush.ts`), on a called pass while the passer holds the ball: each rusher picks his move
 * by the matchup and has a counter for when it stalls, two men next to each other may swap lanes (a stunt), and a called
 * linebacker blitz may come late. The line passes a stunt or a late man off when it sees him in time. A person's defender is
 * never given a plan. Every draw is a side draw: none of the play's rolls are spent.
 */
export interface OlRushConfig {
  enabled: boolean;
  moves: {
    /** Log-weights of the first move: `base` + `perEdge` × (his rating − his blocker's, each −1…1; for `bull` also `perMass` per unit of weight between them); the widest rushers lean `edgeSpeed` more to speed. His own record leans it too, as before. */
    base: Record<'power' | 'speed' | 'bull', number>;
    perEdge: number;
    perMass: number;
    edgeSpeed: number;
    /** What each phase of a block does: the first move for `firstMs`, then the counter's window, then a stalemate. */
    firstMs: number;
    counterMs: number;
    /** The counter may start up to this much later (drawn per man, per snap). */
    counterSpreadMs: number;
    phases: Record<'power' | 'speed' | 'bull' | 'inside' | 'pull' | 'stall', OlRushPhase>;
    /** The counter that follows each first move. */
    counterOf: Record<'power' | 'speed' | 'bull', 'inside' | 'pull'>;
    /** The first blocker's awareness reads the counter: its shed factor × (1 − this × his awareness, −1…1). */
    counterRead: number;
    /** …never below this. */
    counterReadMin: number;
  };
  stunts: {
    /** Chance that a side with an end and a tackle next to each other runs one; never more than `most` a snap. */
    chance: number;
    most: number;
    /** Share of stunts where the tackle goes first and the end loops (the rest are the other way round). */
    tackleFirst: number;
    /** The two men line up no further apart than this (yd across), the end at least `endFromYds` from the ball. */
    apartYds: number;
    endFromYds: number;
    /** An end who goes first drives at the gap between the two, down to `crashDepthYds` behind the line; the first man and his block drift that way at `dragYdsPerS` for `dragMs`. */
    crashDepthYds: number;
    dragYdsPerS: number;
    dragMs: number;
    /** The looper steps round behind him, this far off the line, for at most `loopMs`, then turns in at `laneYds` past where his partner lined up (toward the ball for an end, away for a tackle). */
    loopDepthYds: number;
    loopMs: number;
    laneYds: number;
  };
  delay: {
    /** Chance a snap that one of the called linebacker blitzers comes late (never more than one), and how long he holds before he goes. */
    chance: number;
    fromMs: number;
    spreadMs: number;
    /** While he waits he creeps up to `creepToYds` off the line at `creepYdsPerS`. */
    creepToYds: number;
    creepYdsPerS: number;
    /** He goes through the widest gap within this many yards of him. */
    gapReachYds: number;
  };
  /**
   * PARKED, off even with `next.ol` on: with `lookMs` 0 the star is doubled, but the spare man is stuck in the double when a man comes late
   * (a steered linebacker blocked 5% of the time, not 90%); with 1300 the pickup holds and the star isn't doubled.
   * A blocker with nobody to block helps on the most dangerous man near him, picked at the snap: the matchup of a rusher with his own
   * blocker counts `ydsPerEdge` yards a point against how far he is across, within `reachYds`; near-equals within `tieYds` are drawn. He looks first: he commits to it only from `lookMs` after the snap
   * (in a double team he can't get across to a man who comes late). Someone running free still
   * comes first. `enabled: false`: the nearest man, and the left one of two.
   */
  help: { enabled: boolean; reachYds: number; ydsPerEdge: number; tieYds: number; lookMs: number };
  /** Steering: a man turns for the passer once he is `throughYds` behind the line, and is aimed `pastYds` beyond a lane so he doesn't brake for it. A man who lined up within `middleYds` of the ball is on neither side: he may stunt with either end, and his moves don't slide his block. */
  steer: { throughYds: number; pastYds: number; middleYds: number };
  /**
   * Passing off: nobody blocks a late man before the line has seen him: `insideMs` after the snap for an end looping in (behind the crowd), `outsideMs` for a tackle
   * looping out, `blitzMs` after a late blitzer goes, for average men; `perAwarenessMs` off when the two blockers nearest him have 100
   * awareness (added at 0), and up to `spreadMs` later (drawn per snap). A man in a double team leaves it for him if he is within `reachYds` of his way.
   */
  seen: { insideMs: number; outsideMs: number; blitzMs: number; perAwarenessMs: number; spreadMs: number; reachYds: number };
}

/** One phase of a rusher's plan while he is blocked. */
export interface OlRushPhase {
  /** The chance to get off × this. */
  shedFactor: number;
  /** The pocket push × this, while it goes toward the passer. */
  pushFactor: number;
  /** The rating it is won with, his against the blocker's, and how much it counts. */
  rating: RatingKey | null;
  ratingWeight: number;
  /** How fast the block slides across, in yd/s: out toward the sideline (+) or in across the blocker's face (−). */
  acrossYdsPerS: number;
}

export const DEFAULT_OL_RUSH: OlRushConfig = {
  enabled: true,
  moves: {
    base: { power: 1, speed: 0.4, bull: 0.4 },
    perEdge: 2.5,
    perMass: 0.8,
    edgeSpeed: 0.8,
    firstMs: 900,
    counterMs: 500,
    counterSpreadMs: 500,
    phases: {
      power: { shedFactor: 1, pushFactor: 1, rating: null, ratingWeight: 0, acrossYdsPerS: 0 },
      speed: { shedFactor: 1.1, pushFactor: 0.5, rating: 'speed', ratingWeight: 0.4, acrossYdsPerS: 0.9 },
      bull: { shedFactor: 0.5, pushFactor: 1.8, rating: 'strength', ratingWeight: 0.4, acrossYdsPerS: 0 },
      inside: { shedFactor: 2.2, pushFactor: 0.7, rating: 'agility', ratingWeight: 0.4, acrossYdsPerS: -1.8 },
      pull: { shedFactor: 2.2, pushFactor: 0.3, rating: 'agility', ratingWeight: 0.3, acrossYdsPerS: 0.8 },
      stall: { shedFactor: 0.75, pushFactor: 0.9, rating: null, ratingWeight: 0, acrossYdsPerS: 0 },
    },
    counterOf: { power: 'inside', speed: 'inside', bull: 'pull' },
    counterRead: 0.5,
    counterReadMin: 0.1,
  },
  stunts: { chance: 0.16, most: 1, tackleFirst: 0.6, apartYds: 3.6, endFromYds: 2.8, crashDepthYds: 1, dragYdsPerS: 1.9, dragMs: 700, loopDepthYds: 0.9, loopMs: 1100, laneYds: 0.2 },
  delay: { chance: 0.25, fromMs: 650, spreadMs: 450, creepToYds: 2.6, creepYdsPerS: 1.8, gapReachYds: 3.5 },
  help: { enabled: false, reachYds: 3, ydsPerEdge: 4, tieYds: 0.6, lookMs: 0 },
  steer: { throughYds: 0.5, pastYds: 1.5, middleYds: 0.4 },
  seen: { insideMs: 1400, outsideMs: 1050, blitzMs: 300, perAwarenessMs: 350, spreadMs: 700, reachYds: 2.6 },
};
