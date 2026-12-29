import type { RatingKey } from '../ratings';

/**
 * Your defender (lane DU of docs/away/queue.md). Off by default: with `enabled` false nothing here is read, a `defMove`
 * input does nothing, and the play carries no extra state. Logic: `sim/next/du_rush.ts`.
 */

/** The moves a person's blocked defender can make (`{ type: 'defMove', move, dir }`). */
export const RUSH_MOVES = ['swim', 'rip', 'bull', 'spin'] as const;
export type DuRushMove = (typeof RUSH_MOVES)[number];
/** What else he can be told: how to play the ball in the air, get his hands up at the line, or throw himself into a hit. */
export const BALL_MOVES = ['pick', 'swat', 'hands', 'hit'] as const;
export type DuBallMove = (typeof BALL_MOVES)[number];
/** `getOff`: off the ball with the snap. */
export type DefMove = DuRushMove | DuBallMove | 'getOff';

/** Going up for a ball in the air one way or the other, in place of `defender.playBall`'s numbers (same range and timing). */
export interface DuJumpSpec {
  /** Added to his contest score, and to his reach (a share of it), at perfect timing. */
  bonus: number;
  reachScale: number;
  /** Winning the ball he holds on this often at perfect timing (0 = he only ever knocks it away). */
  interceptChance: number;
  /** Gone up too soon: taken off his contest score. */
  earlyPenalty: number;
  /** If the receiver comes down with it, he is out of the play this long, ms. */
  beatenStunMs: number;
}

export interface DuMoveSpec {
  /** Chance for an even matchup, pressed at middling timing against a blocker standing square. */
  base: number;
  /** Times the block's power difference (rusher − blockers, about −1…1). */
  perPower: number;
  /** The rating it is won with, against the blocker's `against`, and how much the gap counts (each −1…1). */
  rating: RatingKey;
  against: RatingKey;
  perRating: number;
  /** Perfect timing adds this; hopeless timing takes it off. */
  timing: number;
  /** Added times how far the blocker leans the other way (taken off if he already leans to this side). */
  counter: number;
  /** Added when the blocker has sat down against a bull rush. */
  vsAnchor: number;
  /** The next move waits this long after it, in ms. */
  cooldownMs: number;
  /** Stopped, he is knocked back this far at the worst timing (half that at the best), in yards. */
  knockBackYds: number;
}

export interface NextDuConfig {
  enabled: boolean;
  rush: {
    moves: Record<DuRushMove, DuMoveSpec>;
    minChance: number;
    maxChance: number;
    /** Each earlier use of the same move this play takes this off: the blocker has seen it. */
    repeat: number;
    /** A double team takes this off. */
    double: number;
    /** The one-button move (`defAction` while blocked) is a plain rip toward the ball, and takes this off. */
    auto: number;
    /**
     * The blocker's hands. He punches `firstMs` after they lock up, then about every `cycleMs` (each cycle up to
     * `jitter` shorter or longer; a blocker with better awareness varies more, by `perAwareness`). A move is best
     * pressed `idealMs` before a punch lands, and worth nothing extra `windowMs` or more from that.
     */
    hands: { firstMs: number; cycleMs: number; jitter: number; perAwareness: number; idealMs: number; windowMs: number };
    /**
     * Setting him up. Holding the stick to a side works him that way at `workYdsPerS` and the blocker leans with it: to
     * `steerLean` at most, at `leanPerS`. A stopped swim, rip or spin leaves him leaning fully to that side for
     * `overMs`: the counter's window.
     */
    setUp: { workYdsPerS: number; steerLean: number; leanPerS: number; overMs: number };
    /** A bull that works walks the block at the ball at `ydsPerS` for `ms` (stopping `shortYds` away); either way the blocker sits down for `anchorMs`. */
    bull: { ydsPerS: number; ms: number; shortYds: number; anchorMs: number };
    /** A win leaves him unblockable for `freeMs` to `cleanFreeMs` (worst to best timing), off the block at `burstYdsPerS` to `cleanBurstYdsPerS`, `aside` yards across for each yard on. */
    win: { freeMs: number; cleanFreeMs: number; burstYdsPerS: number; cleanBurstYdsPerS: number; aside: number };
  };
  /**
   * Off the ball: a man in the rush who goes within `windowMs` of the snap, once. Best up to `bestMs` after it, nothing
   * at the window's end. He fires out at `yps` to `bestYps`, and for `edgeMs` after the snap the blocker is that much
   * later: `edge` at best is added to a move's chance.
   */
  getOff: { windowMs: number; bestMs: number; yps: number; bestYps: number; edge: number; edgeMs: number };
  /** Go for the pick, or just knock it down. */
  jump: Record<'pick' | 'swat', DuJumpSpec>;
  /**
   * Flat-footed: taken off the contest score of a defender who plays the ball without going up for it (a person's man
   * nobody pressed for, an engine-run one who chose not to or was never near his moment). A man playing the receiver
   * (`defense.catchPoint`) is not playing the ball and loses nothing. 0: the ordinary play is worth what it always was.
   */
  flat: number;
  /**
   * Hands up as he throws: up for `upMs` (his rush stops, and a block gives `giveYdsPerS` back), again after `cooldownMs`.
   * A throw past him within `reachYds` of the passer and `laneDeg` of its line is batted with `chance`, plus `perInch`
   * over his position's height, less `perYd` from the passer.
   */
  hands: { upMs: number; cooldownMs: number; giveYdsPerS: number; reachYds: number; laneDeg: number; chance: number; perInch: number; perYd: number; maxChance: number };
  /**
   * The hit: he launches along his line at `speed` times his top speed for `lungeMs`, no steering. Reaching the man with
   * the ball, his usual chance is multiplied by `worst` to `best` by timing: best `idealMs` after the press, worst
   * `windowMs` from that. From `bigAt` timing it is a big hit (`yac.tackleStyle.hit`: stopped cold, more fumbles). No
   * one there, or a hit that slides off, leaves him down for `missStunMs`. He can start one from `rangeYds` away.
   * A big hit on the passer knocks the ball out this often: `strip`, less `perBallSecurity` at a 100 passer (none with
   * `yac.fumbles` off, on a run, or in his own end zone; the league's `chancePerTackle` dial scales it); who falls on it is `yac.fumbles`'s own chance.
   */
  hit: { rangeYds: number; speed: number; lungeMs: number; idealMs: number; windowMs: number; worst: number; best: number; bigAt: number; missStunMs: number; strip: number; perBallSecurity: number };
  /**
   * Strafing (a `defSteer` shorter than `below`; the stick inside its inner ring): he slides at `speed` of his top speed
   * with his eyes on the ball and turns `turn` times quicker; for `breakMs` after, he breaks on it as quickly.
   */
  strafe: { below: number; speed: number; turn: number; breakMs: number };
  /**
   * Engine-run defenders play the ball as a person can (`sim/next/du_ai.ts`; docs/decisions/ai_defender_moves.md): a man
   * within `defender.playBall.rangeYds` of where a pass comes down goes up for the pick, swats it, or plays it as he
   * always did, whichever is worth most in expected points. His timing is every engine-run player's (`moves.ai.timing`:
   * the carrier's own error, by `awareness`). The jump is the person's own (`jump`, `defender.playBall`'s timing, the beaten
   * man's time on the ground): nothing here changes what a jump does, only who may choose one. On by default since 2026-12-29
   * (docs/decisions/switch_on_5.md); off, and whenever `enabled` above is off: nobody but the person's man goes up.
   */
  ai: {
    enabled: boolean;
    /**
     * What a man who went up and was beaten to the ball gives up by lying on the ground (`jump.*.beatenStunMs`), in
     * expected points a catch, by the jump he tried. Measured, not chosen: league snaps replayed from the log, each
     * beaten jumper's catch played to the whistle with him down and again with him on his feet
     * (`LONG=1 test/league/ai_defender_moves.test.ts`). Everything else he weighs is the game's own expected points
     * (`duAiStakes`, `qb.epa`).
     */
    beatenEpa: Record<'pick' | 'swat', number>;
    /**
     * The physics that go with it, for everybody who plays a ball in the air (a person's man too): laid under the
     * config as the new defaults of `flat` and of these `jump` values while `enabled` is on (`withJumpPhysics` in
     * config/game.ts; a value a league, a difficulty level or a drill changed keeps its proportion, `evScaled`). The
     * ordinary contest was tuned to real football with nobody going up, so a jump on top of it was pure gain; with
     * these, going up well is how a defender earns what the ordinary play gave him, and not going up costs him.
     * Calibrated with engine-run defenders on (docs/decisions/defender_jump_physics.md).
     */
    physics: { flat: number; jump: { pick: Pick<DuJumpSpec, 'bonus' | 'reachScale' | 'interceptChance'>; swat: Pick<DuJumpSpec, 'bonus' | 'reachScale'> } };
  };
}

export const DEFAULT_NEXT_DU: NextDuConfig = {
  enabled: false,
  rush: {
    moves: {
      // Quick hands over the top: the best counter, and the most to lose when it is guessed.
      swim: { base: 0.15, perPower: 0.2, rating: 'agility', against: 'agility', perRating: 0.12, timing: 0.16, counter: 0.24, vsAnchor: 0.18, cooldownMs: 850, knockBackYds: 0.6 },
      // Under the arm: steadier, leans on power.
      rip: { base: 0.18, perPower: 0.3, rating: 'strength', against: 'strength', perRating: 0.06, timing: 0.12, counter: 0.16, vsAnchor: 0.08, cooldownMs: 750, knockBackYds: 0.35 },
      // Straight through him: moves the pocket and sits him down, never sheds.
      bull: { base: 0.45, perPower: 0.45, rating: 'strength', against: 'strength', perRating: 0.12, timing: 0.18, counter: 0, vsAnchor: -0.25, cooldownMs: 650, knockBackYds: 0.2 },
      // Back across his body: poor cold, deadly once he has overset.
      spin: { base: 0.03, perPower: 0.12, rating: 'agility', against: 'agility', perRating: 0.12, timing: 0.16, counter: 0.4, vsAnchor: 0.1, cooldownMs: 1000, knockBackYds: 0.7 },
    },
    minChance: 0.03,
    maxChance: 0.88,
    repeat: 0.07,
    double: 0.15,
    auto: 0.05,
    hands: { firstMs: 600, cycleMs: 720, jitter: 0.12, perAwareness: 0.1, idealMs: 110, windowMs: 260 },
    setUp: { workYdsPerS: 0.9, steerLean: 0.6, leanPerS: 1.8, overMs: 900 },
    bull: { ydsPerS: 2.4, ms: 600, shortYds: 1.3, anchorMs: 1100 },
    win: { freeMs: 700, cleanFreeMs: 1300, burstYdsPerS: 3, cleanBurstYdsPerS: 5.5, aside: 0.7 },
  },
  getOff: { windowMs: 500, bestMs: 200, yps: 2, bestYps: 5, edge: 0.05, edgeMs: 1300 },
  jump: {
    pick: { bonus: 0.4, reachScale: 0.2, interceptChance: 0.5, earlyPenalty: 0.9, beatenStunMs: 1100 },
    swat: { bonus: 1.3, reachScale: 0.5, interceptChance: 0, earlyPenalty: 0.35, beatenStunMs: 300 },
  },
  flat: 0,
  hands: { upMs: 450, cooldownMs: 1000, giveYdsPerS: 0.8, reachYds: 7, laneDeg: 22, chance: 0.7, perInch: 0.03, perYd: 0.05, maxChance: 0.75 },
  hit: { rangeYds: 7, speed: 1.1, lungeMs: 300, idealMs: 150, windowMs: 200, worst: 0.4, best: 0.9, bigAt: 0.6, missStunMs: 1200, strip: 0.2, perBallSecurity: 0.12 },
  strafe: { below: 0.8, speed: 0.6, turn: 3, breakMs: 350 },
  ai: { enabled: true, beatenEpa: { pick: 0.83, swat: 0.09 }, physics: { flat: 0.4, jump: { pick: { bonus: 0.5, reachScale: 0.1, interceptChance: 0.35 }, swat: { bonus: 0.75, reachScale: 0.25 } } } },
};
