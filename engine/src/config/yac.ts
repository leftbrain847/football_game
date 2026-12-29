import type { LearnedChoice, LearnPrior } from './learning';

export const CARRIER_CONTROLS = ['auto', 'player'] as const;
export type CarrierControl = (typeof CARRIER_CONTROLS)[number];

/** After the catch: the carrier runs, teammates block, defenders tackle. */
export interface YacConfig {
  /** Off = a catch ends the play where it is caught. */
  enabled: boolean;
  /** Registered after-catch offense policy (carrier + blockers). */
  policy: string;
  carrier: {
    /** Defenders within this many yards push the carrier's path away. */
    avoidRadiusYds: number;
    /** Strength of that push relative to running straight upfield (1). */
    avoidWeight: number;
    /** Keep this far off the sideline, in yards. */
    sidelineBufferYds: number;
    /** Defenders more than this far behind the carrier are ignored, in yards. */
    ignoreBehindYds: number;
    /** How much a defender's push acts along the field (0 = only sideways) relative to across it. */
    avoidAlongWeight: number;
    /** The carrier always keeps at least this much upfield in his heading (0–1). */
    minUpfield: number;
    /** How far ahead the carrier aims each tick, in yards. */
    lookaheadYds: number;
    /** `auto`: the carrier finds his own way. `player`: the person steers (steer input). */
    control: CarrierControl;
    /** A person-steered carrier turns this many times faster than his route running. */
    steeredTurnFactor: number;
    /** Top speed with the ball after a catch, as a fraction of his speed running routes. */
    speedFactor: number;
    /** Top speed of a back carrying a designed run (he takes it running, ball tucked), as a fraction of his top speed. */
    runSpeedFactor: number;
  };
  block: {
    /** A blocker engages a defender within (both radii + this), in yards. */
    engageMarginYds: number;
    /** How long an engagement lasts, in ms. */
    durationMs: number;
    /** A defender can't be re-engaged for this long after shedding a block, in ms. */
    cooldownMs: number;
    /** Engaged defender's speed multiplier. */
    defenderSlow: number;
    /** Engaged blocker's speed multiplier. */
    blockerSlow: number;
    /** Blockers aim this far in front of their defender, toward the carrier, in yards. */
    leadYds: number;
    /** Choosing a man: extra cost per yard a defender is behind the carrier (blockers look downfield first). */
    behindCostPerYd: number;
    /** A blocker with nobody to pick up runs this far ahead of the man with the ball, in yards. */
    escortAheadYds: number;
    /** Spare blockers fan out this far apart across the field, in yards. */
    escortSpreadYds: number;
  };
  tackle: {
    /** A free defender within (both radii + this) of the carrier can tackle, in yards; 0 = the circles must touch. */
    marginYds: number;
    /**
     * The reach of a tackle, center to center, in yards (J, 2026-12-06: "the interactions between players are too
     * imprecise"): a man's arms close on the carrier from this far. Null: both disk radii + `marginYds`, the disks' old
     * reach (2.2–2.4 yd: tackles were made from 2.36 yd at the median). A dive adds `tackleStyle.dive.reachYds`.
     */
    reachYds: number | null;
    /** Chance per tick of contact that the tackle holds, for neutral players. */
    chancePerTick: number;
    /** Added to it at a 100 tackling (taken off at 0). */
    perTackling: number;
    /** Added to it at a 100 tackler strength. */
    perStrength: number;
    /** Taken off it at a 100 carrier elusiveness. */
    perElusiveness: number;
    /** Taken off it at a 100 carrier strength. */
    perCarrierStrength: number;
    /** The chance never drops below / rises above these. */
    minChance: number;
    maxChance: number;
    /** Forward progress: the carrier falls this far forward when he's tackled, in yards (below 0: a standing man is stood up)… */
    fallForwardYds: number;
    /** …plus his upfield speed (yd/s) times this many seconds (he drives on through the contact)… */
    momentumS: number;
    /** …plus this times (carrier strength Δ − tackler strength Δ), each −1…1… */
    fallPerStrengthYds: number;
    /** …never more than this either way, in yards. */
    maxFallYds: number;
    /**
     * Spot = real forward progress (J, 2026-12-18; docs/decisions/spot_forward_progress.md): true spots a tackled
     * carrier at his contact y + max(0, fall), the fall after the tackle style (a hit's `stopYds`, a dive's `fallYds`),
     * so falling forward still counts and being driven back (or stopped short behind the contact) costs no ground.
     * False: contact y + fall, which can be behind the contact point. Across the field is unchanged (the carrier's x,
     * spotted between the hashes by the series). Default true (flipped with its golden re-pin; false replays the old spot).
     */
    forwardProgressOnly: boolean;
    /** A tackler coming from behind the carrier (chasing him) only gets an arm on him: the chance is scaled toward this, by how far behind he comes from (1 = no effect). */
    fromBehindFactor: number;
    /** A defender tied up in a block still gets an arm on a carrier who runs by him: his chance is multiplied by this. */
    blockedFactor: number;
    /** A missed tackle leaves the defender unable to tackle (and slowed) this long, in ms. */
    missStunMs: number;
    /** A stunned defender's speed multiplier. */
    stunSlow: number;
  };
  /**
   * Tackle styles (decision `tackle`, config/learning.ts): an engine-run defender not tied up in a block calls one the
   * first time the carrier comes within his reach (a dive's reach included) and keeps it for the play (a
   * `LearnedChoice`: the model's `wrap` at `modelWeight`, `hit` and `dive` at `otherPrior`, leaned by his record, which
   * earns the snap's EPA negated). The pick is a side draw (`sideDraw`): a `wrap` call spends none of the play's rolls
   * and tackles exactly as before. `hit`: his chance × `chanceFactor`; a made tackle stops the carrier `stopYds` shorter
   * and the fumble chance × `fumbleFactor`. `dive`: he tries from `reachYds` further out, chance × `chanceFactor`, a
   * miss stuns him × `missStunFactor` (on the ground), a made one lets the carrier fall `fallYds` further forward.
   * `enabled: false`: no call, every tackle a wrap.
   */
  /**
   * Tackle geometry and commitment (J, 2026-12-06: "Tackles may initiate from too far away"; sim/yac.ts
   * `tackleGeometry`). The arms' part of the reach (past both bodies, `body.collision.armYds`; with bodies off, past
   * the disks) depends on where the tackler comes from relative to the carrier's run: × `armFront` square in front of
   * him, × `armSide` beside him, × `armBehind` from behind (an arm tackle from an awkward angle reaches less), blended
   * by the cosine between them. A tackler running is committed to his line (his aim point): from `squareYps` (square
   * and balanced: none) to `fullCommitYps` (fully). The carrier off that line (`off`: (1 − cos of the angle between his
   * run and the carrier) / 2, so 0 dead on, 0.5 square across, 1 behind his back, × how committed) costs him
   * `chanceLoss` × off of his chance and `reachLoss` × off of his arms: a sharp cut, or a carrier past his shoulder,
   * beats a committed man; a square one keeps his tackle. A dive still adds `tackleStyle.dive.reachYds` on top (the
   * shoestring reaches further). `scope`: `person` (the default) only on a carrier a person drives
   * (`carrier.control: 'player'`), so simmed games play as before; `all` every carrier (on 40 league games: 25.9 ppg and 4.43
   * yd a carry without it; arms 1/0.85/0.6 with losses 0.5 from 2 to 6 yd/s, 41.6 and 7.35; arms 1.1/1/0.8 with these
   * losses, 28.8 and 5.05: the league's tackling is a sharp dial). `enabled: false`: the reach and chance as before,
   * bit for bit.
   */
  tackleAngle: {
    enabled: boolean;
    scope: 'person' | 'all';
    armFront: number;
    armSide: number;
    armBehind: number;
    squareYps: number;
    fullCommitYps: number;
    chanceLoss: number;
    reachLoss: number;
  };
  tackleStyle: LearnedChoice & {
    enabled: boolean;
    hit: { chanceFactor: number; stopYds: number; fumbleFactor: number };
    dive: { reachYds: number; chanceFactor: number; missStunFactor: number; fallYds: number };
  };
  /** Tossing it to a teammate after the catch. */
  lateral: {
    enabled: boolean;
    /** Toss speed, in yd/s. */
    speedYdsPerS: number;
    /** The target's catch reach is multiplied by this (laterals are meant to be caught, even wild ones). */
    catchRadiusScale: number;
    /** Added to the target's contest score against defenders. */
    catchBonus: number;
    /** How far a teammate may be ahead of the carrier and still take a lateral (it's thrown level with the carrier), in yards. */
    forwardToleranceYds: number;
    /**
     * Chance per tick that a carrier the engine runs tosses a lateral (house rules about laterals need some to fire in
     * a simmed game). 0, the standard: never, and no roll is made.
     */
    aiChancePerTick: number;
    /** The farthest teammate (level or behind) that carrier will toss to, in yards. */
    aiMaxYds: number;
    /**
     * His own record (decision `lateral`, config/learning.ts: keep or toss) moves that chance's logit `perEpa` per
     * point his tosses have earned over his keeps (shrunk by `priorTries`), held to ±`maxShift`. Only while
     * `aiChancePerTick` > 0; no record: the chance alone.
     */
    learn: LearnPrior & { perEpa: number; maxShift: number };
  };
  /**
   * An arm tackle (J, 2026-12-06, a UAT knob): a free defender's missed tackle from the side or behind still costs the
   * carrier speed: `strength` × `slowShare` × (1 − c) / 2 of his top speed for `durationMs` and of his speed at once
   * (c: +1 met square in front, −1 from straight behind, as `yac.tackleAngle` reads the angle). `strength` 0 (the
   * default): a miss costs him nothing, as before.
   */
  armTackle: { strength: number; slowShare: number; durationMs: number };
  /** A tackle may knock the ball loose (lost fumbles end drives). */
  fumbles: {
    enabled: boolean;
    /** Chance per tackle for neutral players. */
    chancePerTackle: number;
    /** Taken off at a 100 ball security (added at 0). */
    perBallSecurity: number;
    /** Added at a 100 tackler strength. */
    perTacklerStrength: number;
    /** Chance the offense falls on it (else it's a turnover). */
    offenseRecoveryChance: number;
  };
  /** The whistle blows this long after the catch, in ms. Set it long to play on until a tackle. */
  maxMs: number;
  /** Forward progress: the whistle blows when the carrier hasn't gained ground for this long, in ms (0 = off). */
  stallMs: number;
  /** Touching the sideline ends the play. Off: the sidelines are walls everyone bounces off (`sim.boundaryRestitution`). */
  sidelineEndsPlay: boolean;
}

export const DEFAULT_YAC: YacConfig = {
  enabled: true,
  policy: 'heuristic',
  carrier: { avoidRadiusYds: 7, avoidWeight: 1.6, ignoreBehindYds: 1, avoidAlongWeight: 0.25, minUpfield: 0.2, sidelineBufferYds: 3, lookaheadYds: 6, control: 'auto', steeredTurnFactor: 2.5, speedFactor: 0.87, runSpeedFactor: 1 },
  block: { engageMarginYds: 0.4, durationMs: 400, cooldownMs: 1200, defenderSlow: 0.75, blockerSlow: 0.35, leadYds: 1.2, behindCostPerYd: 4, escortAheadYds: 4, escortSpreadYds: 3 },
  // Tackling (realism harness, test/realism): a defender in reach rolls every tick, and each miss is a `brokenTackle`.
  // At 0.85 per tick (0.7 from behind, 0.3 through a block) full games charted about 19 broken tackles a team; pros
  // about 5–7 missed tackles. Fewer misses cost yards after the catch, so the carrier keeps a little more speed (0.87).
  // On top of run fits and engaged tackles (#65/#66) the same tackling took franchise games to 3.5 yards a carry and
  // 18.6 points. Blocking knobs barely moved that; the back's speed did. So a back on a designed run keeps nearly all
  // his speed (`runSpeedFactor` 0.9 → 0.98; traffic still slows him; at 1 a straight-ahead back outruns the pile) and
  // a chase from behind stays at 0.7: 4.3 a carry, 21.7 points, about 8.7 broken tackles (realism batch, 150 games).
  // Run precision (J, 2026-12-06: "Players score TDs yet don't pass the 2 yard line"): tackles were made from the disks'
  // reach, 2.36 yd center to center at the median, and the ball then spotted 1.67 yd (up to 3) ahead of the carrier's
  // body, so a back hit at the 3 scored. Now a tackle reaches 1.7 yd (arms and a step) and the spot is his body plus
  // what his momentum and strength carry on: −0.2 + 0.15 s × upfield speed (…), never past 1.75 (0.64 yd at the
  // median). 40 league games: 25.29 → 25.85 ppg, 4.53 → 4.66 yd a carry (test/game/run_precision_engine.test.ts).
  // Bodies in space (J, 2026-12-06, `body.collision`): the pile is bodies now, so it holds a back who runs into it
  // without slowing him; a back on a designed run keeps all his speed (`runSpeedFactor` 0.98 → 1). 40 league games:
  // 4.18 → 4.41 yd a carry with bodies (0.98 left them short of 4.2).
  tackle: {
    marginYds: 0.5,
    reachYds: 1.7,
    chancePerTick: 0.95,
    perTackling: 0.15,
    perStrength: 0.05,
    perElusiveness: 0.2,
    perCarrierStrength: 0.05,
    minChance: 0.2,
    maxChance: 0.97,
    fallForwardYds: -0.2,
    momentumS: 0.15,
    fallPerStrengthYds: 0.75,
    maxFallYds: 1.75,
    forwardProgressOnly: true,
    fromBehindFactor: 0.7,
    blockedFactor: 0.5,
    missStunMs: 350,
    stunSlow: 0.4,
  },
  // Off since 2026-12-28 (J: "yeah remove that - if running is too hard that's what the difficulty settings are for"): it only ever helped a
  // carrier a person drives. With it on: head on, his arms reach as today (about 1.65 yd center to center for two average bodies); beside him 0.85 of them,
  // from behind 0.6. Committed from 3 yd/s, fully at 7; dead off his line he keeps 3/4 of his chance and his arms.
  tackleAngle: { enabled: false, scope: 'person', armFront: 1, armSide: 0.85, armBehind: 0.6, squareYps: 3, fullCommitYps: 7, chanceLoss: 0.25, reachLoss: 0.25 },
  // A hit holds 0.85 as often (about four misses for every one a wrap gives up at the standard 0.95 a tick), for a
  // yard less and twice the fumbles; a dive gets there 0.6 yd sooner at 0.8 of the chance and stays down 2.5 times as
  // long when it misses. 3 vs 0: 91% wrap with no record.
  tackleStyle: {
    enabled: true, priorTries: 12, modelWeight: 3, otherPrior: 0, leanPerEpa: 4, maxShift: 2.5,
    hit: { chanceFactor: 0.85, stopYds: 1, fumbleFactor: 2 },
    dive: { reachYds: 0.6, chanceFactor: 0.8, missStunFactor: 2.5, fallYds: 0.5 },
  },
  armTackle: { strength: 0, slowShare: 0.4, durationMs: 500 },
  fumbles: { enabled: true, chancePerTackle: 0.015, perBallSecurity: 0.012, perTacklerStrength: 0.005, offenseRecoveryChance: 0.5 },
  lateral: { enabled: true, speedYdsPerS: 22, catchRadiusScale: 1, catchBonus: 1, forwardToleranceYds: 0.5, aiChancePerTick: 0, aiMaxYds: 12, learn: { enabled: true, priorTries: 12, perEpa: 4, maxShift: 2.5 } },
  maxMs: 15000,
  stallMs: 0,
  sidelineEndsPlay: true,
};
