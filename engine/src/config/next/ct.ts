/** Catching (lane CT of docs/away/queue.md). Aggressive, safe and run-after catches, toe taps. Off by default: with `enabled` false nothing here is read. */

/** How he goes for the ball: up for it at its highest, two hands and tuck it, or on the move. */
export const CATCH_CALLS = ['high', 'secure', 'run'] as const;
export type CatchCall = (typeof CATCH_CALLS)[number];

export interface CatchCallSpec {
  /** Added to his contest score with a defender in the play (low, since he runs to the ball, `track`, and so is usually nearer it than his man)… */
  contested: number;
  /** …and with nobody near. */
  open: number;
  /** Added to the ball's own score (`resolution.groundScore`): below 0 = fewer drops. */
  ground: number;
  /** Contest score per inch he is taller than the nearest defender in the play (shorter costs him), up to `maxInches` either way. */
  perInch: number;
  /** His reach is multiplied by this. */
  reachScale: number;
  /** After the catch: the share of his speed he keeps, and holds as his top speed for `gatherMs`. 1 and 0 = he never breaks stride. */
  speedShare: number;
  gatherMs: number;
}

/** The last part of the ball's flight: its receiver leaves his route and goes to where it is really coming down. */
export interface CatchTrackConfig {
  /** From this long before it arrives, ms. */
  fromMs: number;
  /** His route already takes him this near it: he keeps running it, yards. */
  nearYds: number;
  /** A throw to a spot names the man nearest it as it leaves; one whose route brings him this much nearer when it lands is the man it is for, yards. */
  namedYds: number;
  /** His reach at the catch is multiplied by this: he runs to the ball instead of being given it from afar. */
  reachScale: number;
  /** Added to the ball's own score: a ball he runs down is his more often than one he only leans for, so it must be harder to hold. */
  ground: number;
}

/** Body position: who has the ball between himself and the passer. */
export interface CatchPositionConfig {
  /** Contest score for a receiver with his man wholly behind him (and against him, with the man in front). */
  score: number;
  /** That far ahead along the ball's flight counts in full, yards. */
  fullYds: number;
}

/** Feet in bounds. */
export interface CatchFeetConfig {
  /** A ball coming down at least this far inside the lines needs no toe tap, yards. */
  freeYds: number;
  /** Past a line by more than this, nobody gets a foot down, yards. */
  outYds: number;
  /** A man this tall reaches as far as that; each yard taller moves the ball this far back in for him (shorter, out). */
  heightIn: number;
  perHeightYd: number;
  /** The chance right on the line, and just inside `freeYds`. */
  onLine: number;
  atFree: number;
  /** Per yard a second he is running toward that line, off the chance. */
  perOutYps: number;
  perAgility: number;
  perHands: number;
  /** Added by how he goes for it. */
  byCall: Record<CatchCall, number>;
  minChance: number;
  maxChance: number;
}

/** A hit as the ball gets there can jar it out. */
export interface CatchHitConfig {
  /** Defenders who will be on him within this long, ms. */
  withinMs: number;
  /** The chance for a hit at the instant of the catch, before the rest; it falls to 0 at `withinMs`. */
  chance: number;
  /** Per yard a second they come together above `freeYps`. */
  perYps: number;
  freeYps: number;
  perHands: number;
  perStrength: number;
  /** Multiplied by how he went for it. */
  byCall: Record<CatchCall, number>;
  maxChance: number;
}

/** A ball knocked away can pop up, and anyone near it can still catch it. */
export interface CatchTipConfig {
  chance: number;
  /** How far it goes, yards, and how long it hangs, ms. */
  minYds: number;
  maxYds: number;
  hangMs: number;
  /** Reach and contest score for a man playing the tip. */
  reachScale: number;
  score: number;
  /** A defender who gets there first holds on this often. */
  interceptChance: number;
}

/** How high the ball meets his hands, as a share of his own height, for the drawing (nothing is decided by it). */
export interface CatchMeetConfig {
  byCall: Record<CatchCall, number>;
  /** A ball he only just gets to: he goes down for it (unless he went up). */
  low: number;
  /** That is one still this far off when it arrives, yards. */
  lowFromYds: number;
  /** He starts reaching this long before it gets there, ms, so his hands are out when it does; 0 = he takes it in stride. For a low one, `lowReachMs`. */
  reachMs: Record<CatchCall, number>;
  lowReachMs: number;
  /** Over the last this long, ms, the drawn ball bends to a man who has it in reach, so it comes to his hands and doesn't hop there; full a `handsYds` inside his reach. */
  handsMs: number;
  handsYds: number;
  /** That bend moves at most this fast, yards a second, whatever he does or is told. */
  handsYps: number;
  /** Later than this he doesn't change how he reaches, ms. */
  settleMs: number;
  /** The end of the ball's arc moves at most this fast when the plan changes, in his own heights a second: it bends, it never jumps. */
  bendYps: number;
}

export interface NextCtConfig {
  enabled: boolean;
  calls: Record<CatchCall, CatchCallSpec>;
  maxInches: number;
  /** A call this close to the ball's arrival comes too late: the one before it (or the automatic one) stands, ms. */
  lateMs: number;
  /** The automatic pick, for engine-run receivers and a person who says nothing. */
  auto: {
    /** A defender this close to where the ball comes down puts him in the play, yards. */
    contestYds: number;
    /** In the play, a ball coming down at least this far past the line (or in the end zone) is one to go up for; a shorter one he secures. */
    highFromYds: number;
    /** Nobody in the play, but a defender this close: he secures it before the hit. Nobody that near: he catches and runs. */
    hitYds: number;
    /** Contest score on a ball he goes up for by himself: a person's own call is worth more. */
    highEdge: number;
  };
  track: CatchTrackConfig;
  position: CatchPositionConfig;
  feet: CatchFeetConfig;
  hit: CatchHitConfig;
  tip: CatchTipConfig;
  meet: CatchMeetConfig;
}

export const DEFAULT_NEXT_CT: NextCtConfig = {
  enabled: false,
  // Set together, for the computer's passing to stay near today's and no one call to be the best habit for a person (docs/away/lanes/ct.md has the counts).
  calls: {
    high: { contested: 0, open: -0.04, ground: 0.02, perInch: 0.015, reachScale: 1.12, speedShare: 0.42, gatherMs: 400 },
    secure: { contested: -0.32, open: 0, ground: -0.15, perInch: 0, reachScale: 1, speedShare: 0.76, gatherMs: 250 },
    run: { contested: -0.45, open: 0, ground: 0, perInch: 0, reachScale: 1, speedShare: 1, gatherMs: 0 },
  },
  maxInches: 8,
  lateMs: 100,
  auto: { contestYds: 2.5, highFromYds: 12, hitYds: 3, highEdge: -0.08 },
  track: { fromMs: 600, nearYds: 0.4, namedYds: 1, reachScale: 0.55, ground: 0.15 },
  position: { score: 0.15, fullYds: 1.5 },
  feet: {
    freeYds: 1.2, outYds: 0.8, heightIn: 72, perHeightYd: 0.6, onLine: 0.45, atFree: 0.95, perOutYps: 0.03, perAgility: 0.12, perHands: 0.1,
    byCall: { high: -0.05, secure: 0.12, run: -0.15 }, minChance: 0.05, maxChance: 0.98,
  },
  hit: { withinMs: 250, chance: 0.08, perYps: 0.02, freeYps: 3, perHands: 0.1, perStrength: 0.06, byCall: { high: 1.4, secure: 0.55, run: 1.15 }, maxChance: 0.6 },
  tip: { chance: 0.3, minYds: 0.6, maxYds: 2.5, hangMs: 450, reachScale: 0.6, score: -0.55, interceptChance: 0.75 },
  // Heights and leads fit the kit's clips (3d_engine kits/football: catch_high's hands top out 2.2 m up, 0.42 s in).
  meet: { byCall: { high: 1.18, secure: 0.6, run: 0.72 }, low: 0.3, lowFromYds: 0.9, reachMs: { high: 400, secure: 200, run: 0 }, lowReachMs: 350, handsMs: 300, handsYds: 0.5, handsYps: 10, settleMs: 150, bendYps: 2.5 },
};
