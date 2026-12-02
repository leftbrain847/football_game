import type { DefenseRole } from './disk';

/**
 * Playing defense: the person controls one defender (`controlDefender`), steers him while they hold the dial
 * (`defSteer`; let go and the AI plays his assignment again) and presses one context action (`defAction`): play the
 * ball in the air, dive at the ball carrier, or a pass-rush move while blocked. See `sim/human.ts`.
 */
export interface DefenderControlConfig {
  /** The defender picked before the snap when the person picks nobody: the first role here with a player, nearest the ball. */
  defaultRoles: DefenseRole[];
  /** A steered defender aims this far ahead along the dial's heading, in yards. */
  aimYds: number;
  /** A steered defender turns this many times faster than the AI moves him (what the dial says is what you see). */
  turnFactor: number;
  /** A steer shorter than this counts as letting go (the AI takes him back). */
  deadZone: number;
  /** Playing the ball: a press while a pass is in the air and he is near where it comes down. */
  playBall: {
    /** He can play a ball landing within this many yards of him (at the press). */
    rangeYds: number;
    /** The press counts if it comes within this many ms before the ball arrives; earlier, he jumped too soon. */
    windowMs: number;
    /** Perfect timing: this many ms before it arrives. Quality falls off linearly either side to 0 at the window's edges. */
    idealMs: number;
    /** Added to his contest score at perfect timing (scaled by quality). */
    bonus: number;
    /** His reach (catch radius) grows by this fraction at perfect timing. */
    reachScale: number;
    /** Winning the ball at perfect timing, he holds on for the pick this often (the rest he knocks away); blends down to `resolution.interceptChance` as timing worsens. */
    interceptChance: number;
    /** Added to that at 100 hands (taken off at 0). */
    perHands: number;
    /** Jumping too soon (before the window): taken off his contest score. */
    earlyPenalty: number;
  };
  /** Diving at the ball carrier (or a passer still holding it). */
  dive: {
    /** He can dive at a carrier within this many yards (centre to centre). */
    rangeYds: number;
    /** Added to his normal tackle (or sack) chance when he dives from contact range. */
    bonus: number;
    /** Taken off that chance per yard beyond contact range. */
    perYdBeyond: number;
    minChance: number;
    maxChance: number;
    /** A missed dive leaves him on the ground (slowed, can't tackle) this long, in ms. */
    missStunMs: number;
  };
  /** A pass-rush move while blocked (swim / rip): a roll to shed the block now. */
  rushMove: {
    /** Chance for an even matchup. */
    chance: number;
    /** Added per point of the block's power difference (rusher − blockers, about −1…1). */
    perPower: number;
    minChance: number;
    maxChance: number;
    /** After a move (made or not) the next one waits this long, in ms. */
    cooldownMs: number;
    /** A move that works leaves him unblockable this long, in ms (a clean win, longer than an ordinary shed). */
    freeMs: number;
  };
  /** A defender the person steers into the backfield joins the rush (blockers can pick him up) this many yards past the line. */
  joinRushPastLosYds: number;
}

export const DEFAULT_DEFENDER: DefenderControlConfig = {
  defaultRoles: ['LB', 'S', 'CB', 'DL'],
  aimYds: 6,
  turnFactor: 2,
  deadZone: 0.05,
  playBall: { rangeYds: 4, windowMs: 650, idealMs: 250, bonus: 0.9, reachScale: 0.35, interceptChance: 0.55, perHands: 0.2, earlyPenalty: 0.6 },
  dive: { rangeYds: 2.6, bonus: 0.15, perYdBeyond: 0.22, minChance: 0.1, maxChance: 0.85, missStunMs: 900 },
  rushMove: { chance: 0.4, perPower: 0.3, minChance: 0.1, maxChance: 0.75, cooldownMs: 1200, freeMs: 1000 },
  joinRushPastLosYds: 0.5,
};
