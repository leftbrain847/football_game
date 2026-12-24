/** Running quarterback (lane MQ of docs/away/queue.md). Escapes, throw-or-go at the line, slides and the sideline. Off by default: with `enabled` false nothing here is read. */
export interface NextMqConfig {
  enabled: boolean;
  escape: MqEscapeConfig;
  runner: MqRunnerConfig;
  answer: MqAnswerConfig;
}

/**
 * Leaving the pocket (`sim/next/mq_legs.ts`), on a pass while the passer holds the ball. The engine's own passer looks for a
 * lane once a free rusher is on him or he has nobody left to read; he runs it with his eyes up (he can still throw) and
 * at the line he goes or holds. A person's passer only gets the speed (`personUpShare`): where he goes is the stick's.
 */
export interface MqEscapeConfig {
  /** Not before this long after the snap. With nobody near him: from `takeMs`, `takeReads` reads in, if a lane is open by `takeMarginS` (he takes what they give him), or once his reads are done and `idleMs` has passed. */
  afterMs: number;
  takeMs: number;
  takeReads: number;
  takeMarginS: number;
  idleMs: number;
  /** A free rusher this near sets him looking. */
  heatYds: number;
  /** The chance he is a man to run when it breaks down (one seeded call a play): the base, plus these at a rating 50 over average, held to `min`..`max`. */
  chance: { base: number; perSpeed: number; perElusiveness: number; perAwareness: number; min: number; max: number };
  /**
   * The lanes he sees: straight to a spot `xs` yards across from the ball's spot and `pastYds` past the line. A man blocked, or a
   * blocker, shuts one within `bodyYds` of it; he must beat every free man by `marginS` to every spot on it (looked at each
   * `stepYds`); a man in coverage has his back to it or his eyes on a receiver, so he starts `coverS` late. Each yard across costs `perYdS`; the lane he is in is worth `keepS` more, so he doesn't dither.
   */
  lanes: { xs: number[]; pastYds: number; stepYds: number; bodyYds: number; marginS: number; coverS: number; perYdS: number; keepS: number };
  /** His speed on the way, × his top speed (the pocket's own is `qb.pocket.speedShare`). A person's passer gets `personUpShare` while his stick points at least `personUpY` upfield. */
  speedShare: number;
  personUpShare: number;
  personUpY: number;
  /** Throw or go: from `atYds` behind the line he goes if he beats every free man to a spot `pastYds` past it by `goS`. If a man has come up to meet him he holds along the line, eyes up, for `holdMs`: then he throws it away from outside the pocket, or goes. */
  line: { atYds: number; pastYds: number; goS: number; holdMs: number; holdShare: number };
}

/** Past the line. A slide that has him on the ground is safe from a hit, for the engine's passer and a person's alike; choosing to slide or step out is the engine's own passer only. */
export interface MqRunnerConfig {
  /** Down this long after the slide starts: from then on nobody can hit him. Before it he can still be tackled, so a late slide is a risk. */
  safeAfterMs: number;
  /** He slides once a free man will be on him within `slideMs` (or is within `slideYds`). */
  slideMs: number;
  slideYds: number;
  /** He heads for the sideline when it is this near and a free man this near: a longer run and no hit. */
  sidelineYds: number;
  sidelineThreatYds: number;
  sidelineUpYds: number;
  /** He keeps fighting: this near the first down or the goal line, or short of the sticks on fourth down. */
  fightSticksYds: number;
  fightGoalYds: number;
}

/** The defense's answer (`sim/next/mq_spy.ts`), on a pass against a passer who can run: the engine's defenses only, one or the other, once a play. */
export interface MqAnswerConfig {
  enabled: boolean;
  /** The chance of an answer: `chance` for an average passer, plus `perSpeed` at a speed 50 over average, up to `maxChance`; `spyShare` of them a spy (contain when nobody is free to). */
  chance: number;
  perSpeed: number;
  maxChance: number;
  spyShare: number;
  /** The spy mirrors him `depthYds` past the line, `leadS` ahead of his drift, and comes for him once he is `wideYds` across from the ball's spot or within `nearLineYds` of the line. */
  spy: { depthYds: number; leadS: number; wideYds: number; nearLineYds: number };
  /** Contain: a free edge aims `outYds` outside the passer until he is within `closeYds`. A blocked one's chance to get off × `shedFactor` with the passer in the pocket, × `outShedFactor` once he has come out on his side. */
  contain: { outYds: number; closeYds: number; shedFactor: number; outShedFactor: number };
}

export const DEFAULT_NEXT_MQ: NextMqConfig = {
  enabled: false,
  escape: {
    afterMs: 1400,
    takeMs: 2000,
    takeReads: 2,
    takeMarginS: 0.35,
    idleMs: 3000,
    heatYds: 3.5,
    chance: { base: 0.3, perSpeed: 0.45, perElusiveness: 0.15, perAwareness: -0.1, min: 0.05, max: 0.8 },
    lanes: { xs: [0, -2.5, 2.5, -5, 5, -8, 8, -12, 12], pastYds: 1.5, stepYds: 1.5, bodyYds: 1.1, marginS: 0, coverS: 0.8, perYdS: 0.01, keepS: 0.25 },
    speedShare: 0.85,
    personUpShare: 0.72,
    personUpY: 0.5,
    line: { atYds: 1.5, pastYds: 3, goS: 0, holdMs: 500, holdShare: 0.5 },
  },
  runner: { safeAfterMs: 100, slideMs: 330, slideYds: 1.6, sidelineYds: 6, sidelineThreatYds: 7, sidelineUpYds: 2.5, fightSticksYds: 2.5, fightGoalYds: 4 },
  answer: {
    enabled: true,
    chance: 0.05,
    perSpeed: 0.5,
    maxChance: 0.5,
    spyShare: 0.6,
    spy: { depthYds: 4, leadS: 0.3, wideYds: 3.5, nearLineYds: 4.5 },
    contain: { outYds: 1.8, closeYds: 2.5, shedFactor: 0.75, outShedFactor: 1.8 },
  },
};
